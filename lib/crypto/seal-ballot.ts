import { ml_kem768 } from "@noble/post-quantum/ml-kem.js"

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export interface SealedBallotPayload {
  kemCiphertextB64: string
  ivB64: string
  ciphertextB64: string
  authTagB64: string
}

export async function sealBallotClientSide(params: {
  boxId: string
  ballotNonceHex: string
  kemPublicKeyB64: string
  ranking: string[]
}): Promise<SealedBallotPayload> {
  const publicKey = base64ToBytes(params.kemPublicKeyB64)
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(publicKey)

  const hkdfBaseKey = await window.crypto.subtle.importKey(
    "raw",
    sharedSecret,
    "HKDF",
    false,
    ["deriveKey"]
  )

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode(`fides-box:${params.boxId}`),
      info: new TextEncoder().encode("fides-ml-kem-768-aes-256-gcm"),
    },
    hkdfBaseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  )

  const iv = window.crypto.getRandomValues(new Uint8Array(12))
  const aad = new TextEncoder().encode(`fides:${params.boxId}`)
  const plaintext = new TextEncoder().encode(
    JSON.stringify({
      boxId: params.boxId,
      ballotNonceHex: params.ballotNonceHex,
      ranking: params.ranking,
    })
  )

  const encryptedBuffer = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: aad,
    },
    aesKey,
    plaintext
  )

  // Web Crypto AES-GCM appends the 16-byte authentication tag at the end
  const encryptedBytes = new Uint8Array(encryptedBuffer)
  const ciphertextBytes = encryptedBytes.slice(0, encryptedBytes.length - 16)
  const authTagBytes = encryptedBytes.slice(encryptedBytes.length - 16)

  return {
    kemCiphertextB64: bytesToBase64(cipherText),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(ciphertextBytes),
    authTagB64: bytesToBase64(authTagBytes),
  }
}
