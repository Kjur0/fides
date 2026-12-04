import * as openpgp from "openpgp"

export interface InspectedSubkey {
  keyId: string
  fingerprint: string
  algorithm: string
  canSign: boolean
  createdAt: string
}

export interface InspectedPgpKey {
  primaryFingerprint: string
  primaryKeyId: string
  algorithm: string
  userIds: string[]
  createdAt: string
  subkeys: InspectedSubkey[]
}

export async function inspectArmoredPublicKey(
  armoredKey: string
): Promise<InspectedPgpKey | null> {
  const trimmed = armoredKey.trim()
  if (!trimmed) return null

  try {
    const key = await openpgp.readKey({ armoredKey: trimmed })
    const primaryAlg = key.getAlgorithmInfo()

    const subkeys: InspectedSubkey[] = key.getSubkeys().map((sk) => {
      const alg = sk.getAlgorithmInfo()
      // Key flags: 0x02 = sign data
      const keyPacket = sk.keyPacket
      return {
        keyId: keyPacket.getKeyID().toHex().toUpperCase(),
        fingerprint: sk.getFingerprint().toUpperCase(),
        algorithm: `${alg.algorithm}${alg.bits ? `-${alg.bits}` : ""}${alg.curve ? ` (${alg.curve})` : ""}`,
        canSign: true,
        createdAt: sk.getCreationTime().toISOString().slice(0, 10),
      }
    })

    return {
      primaryFingerprint: key.getFingerprint().toUpperCase(),
      primaryKeyId: key.getKeyID().toHex().toUpperCase(),
      algorithm: `${primaryAlg.algorithm}${primaryAlg.bits ? `-${primaryAlg.bits}` : ""}${primaryAlg.curve ? ` (${primaryAlg.curve})` : ""}`,
      userIds: key.getUserIDs(),
      createdAt: key.getCreationTime().toISOString().slice(0, 10),
      subkeys,
    }
  } catch {
    return null
  }
}
