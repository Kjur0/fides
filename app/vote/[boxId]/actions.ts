"use server"

import { getTranslations } from "next-intl/server"
import {
  getContainers,
  isCosmosNotFoundError,
  type BallotDoc,
  type BoxDoc,
} from "@/lib/db/cosmos"
import { sha3Hex, verifyBallotPass } from "@/lib/crypto/pqc"

export interface CastBallotInput {
  boxId: string
  ballotNonceHex: string
  passSignatureB64: string
  kemCiphertextB64: string
  ivB64: string
  ciphertextB64: string
  authTagB64: string
}

export type CastBallotResult =
  | { ok: true; receiptId: string }
  | { ok: false; alreadyCast?: boolean; error: string }

export async function castBallotAction(
  input: CastBallotInput
): Promise<CastBallotResult> {
  const t = await getTranslations("booth")

  const boxId = input.boxId?.trim() ?? ""
  const ballotNonceHex = input.ballotNonceHex?.trim() ?? ""
  const passSignatureB64 = input.passSignatureB64?.trim() ?? ""
  const kemCiphertextB64 = input.kemCiphertextB64?.trim() ?? ""
  const ivB64 = input.ivB64?.trim() ?? ""
  const ciphertextB64 = input.ciphertextB64?.trim() ?? ""
  const authTagB64 = input.authTagB64?.trim() ?? ""

  if (
    !boxId ||
    !/^[0-9a-f]{64}$/i.test(ballotNonceHex) ||
    !passSignatureB64 ||
    !kemCiphertextB64 ||
    !ivB64 ||
    !ciphertextB64 ||
    !authTagB64
  ) {
    return { ok: false, error: t("incompletePassData") }
  }

  const { boxes, ballots } = await getContainers()

  let box: BoxDoc | undefined
  try {
    const { resource } = await boxes.item(boxId, boxId).read<BoxDoc>()
    box = resource
  } catch (err) {
    if (isCosmosNotFoundError(err)) {
      return { ok: false, error: t("boxNotFound") }
    }
    throw err
  }

  if (!box || box.status !== "open") {
    return { ok: false, error: t("boxNotAcceptingVotes") }
  }

  const validPass = verifyBallotPass({
    boxId: box.id,
    ballotNonceHex,
    passSignatureB64,
    passVerifyKeyB64: box.passVerifyKeyB64,
  })

  if (!validPass) {
    return { ok: false, error: t("invalidPassSignature") }
  }

  const ballotId = sha3Hex(ballotNonceHex.toLowerCase())

  const ballotDoc: BallotDoc = {
    id: ballotId,
    boxId: box.id,
    passSignatureB64,
    kemCiphertextB64,
    ivB64,
    ciphertextB64,
    authTagB64,
  }

  try {
    await ballots.items.create(ballotDoc)
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: number }).code
        : undefined

    if (code === 409) {
      return {
        ok: false,
        alreadyCast: true,
        error: t("alreadyCastError"),
      }
    }
    throw err
  }

  return {
    ok: true,
    receiptId: ballotId.slice(0, 16),
  }
}
