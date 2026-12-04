import "server-only"

import crypto from "node:crypto"
import { getTranslations } from "next-intl/server"
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js"
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import * as openpgp from "openpgp"

export function sha3Hex(input: string | Uint8Array): string {
  return crypto.createHash("sha3-256").update(input).digest("hex")
}

export function generateBoxPqcKeys() {
  const kem = ml_kem768.keygen()
  const dsa = ml_dsa65.keygen()

  return {
    kemPublicKeyB64: Buffer.from(kem.publicKey).toString("base64"),
    kemSecretKeyB64: Buffer.from(kem.secretKey).toString("base64"),
    passVerifyKeyB64: Buffer.from(dsa.publicKey).toString("base64"),
    passSignKeyB64: Buffer.from(dsa.secretKey).toString("base64"),
  }
}

export interface VerifiedGpgReceipt {
  valid: boolean
  signerFingerprint?: string
  keyAlgorithm?: string
  userIds?: string[]
  error?: string
}

export async function verifyCommitteeGpgSignature(params: {
  payloadText: string
  detachedSignatureArmored: string
  publicKeyArmored: string
}): Promise<VerifiedGpgReceipt> {
  const t = await getTranslations("committeeErrors")
  try {
    if (!params.publicKeyArmored.trim()) {
      return {
        valid: false,
        error: t("activatePkFirst"),
      }
    }

    const publicKey = await openpgp.readKey({
      armoredKey: params.publicKeyArmored.trim(),
    })

    const signature = await openpgp.readSignature({
      armoredSignature: params.detachedSignatureArmored.trim(),
    })

    const message = await openpgp.createMessage({
      text: params.payloadText,
    })

    const verificationResult = await openpgp.verify({
      message,
      signature,
      verificationKeys: publicKey,
    })

    const primarySig = verificationResult.signatures[0]
    if (!primarySig) {
      return { valid: false, error: t("noSignaturesInBlock") }
    }

    await primarySig.verified

    const signingKey = await publicKey.getSigningKey(primarySig.keyID)
    const algInfo = signingKey.getAlgorithmInfo()

    return {
      valid: true,
      signerFingerprint: signingKey.getFingerprint().toUpperCase(),
      keyAlgorithm: `${algInfo.algorithm}${algInfo.bits ? `-${algInfo.bits}` : ""}${algInfo.curve ? ` (${algInfo.curve})` : ""}`,
      userIds: publicKey.getUserIDs(),
    }
  } catch {
    return {
      valid: false,
      error: t("gpgVerificationFailed"),
    }
  }
}

export function buildBallotPassDigest(
  boxId: string,
  ballotNonceHex: string
): Uint8Array {
  return crypto
    .createHash("sha3-256")
    .update(`fides-pass:${boxId}:${ballotNonceHex}`, "utf8")
    .digest()
}

export function signBallotPass(params: {
  boxId: string
  ballotNonceHex: string
  passSignKeyB64: string
}): string {
  const secretKey = new Uint8Array(Buffer.from(params.passSignKeyB64, "base64"))
  const msgDigest = buildBallotPassDigest(params.boxId, params.ballotNonceHex)
  const signature = ml_dsa65.sign(msgDigest, secretKey)
  return Buffer.from(signature).toString("base64")
}

export function verifyBallotPass(params: {
  boxId: string
  ballotNonceHex: string
  passSignatureB64: string
  passVerifyKeyB64: string
}): boolean {
  try {
    const publicKey = new Uint8Array(
      Buffer.from(params.passVerifyKeyB64, "base64")
    )
    const signature = new Uint8Array(
      Buffer.from(params.passSignatureB64, "base64")
    )
    const msgDigest = buildBallotPassDigest(params.boxId, params.ballotNonceHex)
    return ml_dsa65.verify(signature, msgDigest, publicKey)
  } catch {
    return false
  }
}

export interface UnsealedBallotData {
  boxId: string
  ballotNonceHex: string
  ranking: string[]
}

export function unsealBallotServerSide(params: {
  boxId: string
  expectedBallotId: string
  passSignatureB64: string
  passVerifyKeyB64: string
  kemSecretKeyB64: string
  kemCiphertextB64: string
  ivB64: string
  authTagB64: string
  ciphertextB64: string
  allowedCandidates: string[]
}): UnsealedBallotData | null {
  try {
    const secretKey = new Uint8Array(
      Buffer.from(params.kemSecretKeyB64, "base64")
    )
    const cipherText = new Uint8Array(
      Buffer.from(params.kemCiphertextB64, "base64")
    )

    const sharedSecret = ml_kem768.decapsulate(cipherText, secretKey)

    const derivedKey = crypto.hkdfSync(
      "sha256",
      Buffer.from(sharedSecret),
      Buffer.from(`fides-box:${params.boxId}`, "utf8"),
      Buffer.from("fides-ml-kem-768-aes-256-gcm", "utf8"),
      32
    )

    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      Buffer.from(derivedKey),
      Buffer.from(params.ivB64, "base64")
    )
    decipher.setAAD(Buffer.from(`fides:${params.boxId}`, "utf8"))
    decipher.setAuthTag(Buffer.from(params.authTagB64, "base64"))

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(params.ciphertextB64, "base64")),
      decipher.final(),
    ]).toString("utf8")

    const parsed = JSON.parse(decrypted) as Partial<UnsealedBallotData>
    if (
      parsed.boxId !== params.boxId ||
      typeof parsed.ballotNonceHex !== "string" ||
      !Array.isArray(parsed.ranking)
    ) {
      return null
    }

    if (
      sha3Hex(parsed.ballotNonceHex.toLowerCase()) !== params.expectedBallotId
    ) {
      return null
    }

    const sigOk = verifyBallotPass({
      boxId: params.boxId,
      ballotNonceHex: parsed.ballotNonceHex,
      passSignatureB64: params.passSignatureB64,
      passVerifyKeyB64: params.passVerifyKeyB64,
    })
    if (!sigOk) return null

    const validSet = new Set(params.allowedCandidates)
    const seen = new Set<string>()
    const cleanRanking: string[] = []
    for (const entry of parsed.ranking) {
      if (
        typeof entry === "string" &&
        validSet.has(entry) &&
        !seen.has(entry)
      ) {
        seen.add(entry)
        cleanRanking.push(entry)
      }
    }

    if (cleanRanking.length === 0) return null

    return {
      boxId: params.boxId,
      ballotNonceHex: parsed.ballotNonceHex,
      ranking: cleanRanking,
    }
  } catch {
    return null
  }
}
