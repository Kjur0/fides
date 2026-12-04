import "server-only"

import crypto from "node:crypto"
import { getTranslations } from "next-intl/server"
import {
  getContainers,
  isCosmosNotFoundError,
  type CommitteeDoc,
  type CommitteeMember,
  type BoxDoc,
  type BoxReceipt,
  type CommitteeInviteDoc,
} from "@/lib/db/cosmos"
import type { VoterSession } from "@/lib/auth/msal"
import {
  generateBoxPqcKeys,
  verifyCommitteeGpgSignature,
} from "@/lib/crypto/pqc"

function sha3Hex(input: string): string {
  return crypto.createHash("sha3-256").update(input, "utf8").digest("hex")
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export async function getActiveCommittee(): Promise<CommitteeDoc | null> {
  const { committee } = await getContainers()
  try {
    const { resource } = await committee
      .item("active_committee", "active_committee")
      .read<CommitteeDoc>()
    return resource ?? null
  } catch (err) {
    if (isCosmosNotFoundError(err)) return null
    throw err
  }
}

export async function getCommitteeRoleForUser(
  oid: string
): Promise<"lead" | "member" | null> {
  const doc = await getActiveCommittee()
  if (!doc) return null
  if (doc.leadId === oid) return "lead"
  const found = doc.members.find((m) => m.memberId === oid)
  return found ? found.role : null
}

export async function resetCommitteeWithCode(
  rawCode: string,
  user: VoterSession
): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTranslations("committeeErrors")
  const normalized = rawCode.trim().toUpperCase()
  if (!normalized) {
    return { ok: false, error: t("enterResetCode") }
  }

  const { admin, committee } = await getContainers()

  let resetDoc: { id: string; codeHashHex: string } | undefined
  try {
    const { resource } = await admin
      .item("committee_reset", "committee_reset")
      .read<{ id: string; codeHashHex: string }>()
    resetDoc = resource
  } catch (err) {
    if (isCosmosNotFoundError(err)) {
      return { ok: false, error: t("noActiveResetCode") }
    }
    throw err
  }

  if (!resetDoc) {
    return { ok: false, error: t("noActiveResetCode") }
  }

  const submittedHash = sha3Hex(normalized)
  if (!safeEqualHex(submittedHash, resetDoc.codeHashHex)) {
    return { ok: false, error: t("invalidResetCode") }
  }

  await admin.item("committee_reset", "committee_reset").delete()

  const { resources: existingDocs } = await committee.items
    .query<{ id: string }>("SELECT c.id FROM c")
    .fetchAll()

  await Promise.all(
    existingDocs
      .filter((d) => d.id !== "active_committee")
      .map((d) =>
        committee
          .item(d.id, d.id)
          .delete()
          .catch(() => {})
      )
  )

  const leadMember: CommitteeMember = {
    memberId: user.oid,
    label: user.name || user.email || user.oid,
    role: "lead",
  }

  const newCommittee: CommitteeDoc = {
    id: "active_committee",
    leadId: user.oid,
    members: [leadMember],
    publicKeyArmored: "",
    publicKeyActive: false,
    updatedAt: new Date().toISOString(),
  }

  await committee.items.upsert(newCommittee)

  return { ok: true }
}

export async function updateCommitteePublicKey(params: {
  leadOid: string
  publicKeyArmored: string
  declaredAlgorithmPolicy: string
}): Promise<{ ok: true; userIds: string[] } | { ok: false; error: string }> {
  const t = await getTranslations("committeeErrors")
  const current = await getActiveCommittee()
  if (!current || current.leadId !== params.leadOid) {
    return { ok: false, error: t("onlyLeadCanUpdatePk") }
  }

  try {
    const openpgp = await import("openpgp")
    const parsed = await openpgp.readKey({
      armoredKey: params.publicKeyArmored.trim(),
    })

    const { committee } = await getContainers()
    await committee.items.upsert({
      ...current,
      publicKeyArmored: params.publicKeyArmored.trim(),
      publicKeyActive: true,
      declaredAlgorithmPolicy: params.declaredAlgorithmPolicy.trim(),
      updatedAt: new Date().toISOString(),
    })

    return { ok: true, userIds: parsed.getUserIDs() }
  } catch {
    return { ok: false, error: t("invalidOpenPgpKey") }
  }
}

export async function generateCommitteeInviteCode(
  leadOid: string
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const t = await getTranslations("committeeErrors")
  const current = await getActiveCommittee()
  if (!current || current.leadId !== leadOid) {
    return { ok: false, error: t("onlyLeadCanGenerateInvite") }
  }

  const rawCode = `FIDES-INV-${crypto.randomBytes(6).toString("hex").toUpperCase()}`
  const inviteDoc: CommitteeInviteDoc = {
    id: sha3Hex(rawCode),
    createdAt: new Date().toISOString(),
    used: false,
  }

  const { committee } = await getContainers()
  await committee.items.create(inviteDoc)

  return { ok: true, code: rawCode }
}

export function buildBoxReceiptPayload(
  box: BoxDoc,
  targetState: "SEALED" | "CLOSED"
): string {
  return [
    "FIDES-PROTOCOL-v1",
    `STATE:${targetState}`,
    `BOX_ID:${box.id}`,
    `SLUG:${box.slug}`,
    `TITLE:${box.title}`,
    `SEATS:${box.seats ?? 1}`,
    `CANDIDATES:${box.candidates.join("|")}`,
    `KEM_PK_SHA3:${sha3Hex(box.kemPublicKeyB64)}`,
    `PASS_VK_SHA3:${sha3Hex(box.passVerifyKeyB64)}`,
    `ISSUED:${box.ballotsIssued}`,
  ].join("\n")
}

export async function createDraftBox(params: {
  leadOid: string
  title: string
  slug: string
  seats: number
  candidates: string[]
}): Promise<{ ok: true; boxId: string } | { ok: false; error: string }> {
  const t = await getTranslations("committeeErrors")
  const current = await getActiveCommittee()
  if (!current || current.leadId !== params.leadOid) {
    return { ok: false, error: t("noLeadPermissions") }
  }

  const cleanTitle = params.title.trim()
  const cleanSlug = params.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")

  if (!cleanTitle || !cleanSlug) {
    return { ok: false, error: t("enterTitleAndSlug") }
  }

  const cleanCandidates = Array.from(
    new Set(params.candidates.map((c) => c.trim()).filter(Boolean))
  )
  if (cleanCandidates.length < 2) {
    return { ok: false, error: t("minTwoCandidates") }
  }

  const seats = Math.floor(Number(params.seats))
  if (!Number.isInteger(seats) || seats < 1 || seats > cleanCandidates.length) {
    return {
      ok: false,
      error: t("seatsRangeError", { max: cleanCandidates.length }),
    }
  }

  const boxId = crypto.randomUUID()
  const keys = generateBoxPqcKeys()

  const boxDoc: BoxDoc = {
    id: boxId,
    slug: cleanSlug,
    title: cleanTitle,
    status: "draft",
    seats,
    candidates: cleanCandidates,
    kemPublicKeyB64: keys.kemPublicKeyB64,
    passVerifyKeyB64: keys.passVerifyKeyB64,
    ballotsIssued: 0,
    createdAt: new Date().toISOString(),
  }

  const { boxes, admin } = await getContainers()
  await boxes.items.create(boxDoc)

  await admin.items.upsert({
    id: `box_keys_${boxId}`,
    passSignKeyB64: keys.passSignKeyB64,
    kemSecretKeyB64: keys.kemSecretKeyB64,
  })

  return { ok: true, boxId }
}

export async function transitionBoxWithGpgReceipt(params: {
  actorOid: string
  boxId: string
  targetState: "SEALED" | "CLOSED"
  detachedSignatureArmored: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTranslations("committeeErrors")
  const current = await getActiveCommittee()
  if (!current) {
    return { ok: false, error: t("noActiveCommittee") }
  }

  const isMember =
    current.leadId === params.actorOid ||
    current.members.some((m) => m.memberId === params.actorOid)
  if (!isMember) {
    return { ok: false, error: t("noMemberPermissions") }
  }

  if (!current.publicKeyActive || !current.publicKeyArmored) {
    return { ok: false, error: t("activatePkFirst") }
  }

  const { boxes } = await getContainers()
  const { resource: box } = await boxes
    .item(params.boxId, params.boxId)
    .read<BoxDoc>()

  if (!box) {
    return { ok: false, error: t("boxNotFound") }
  }

  if (params.targetState === "SEALED" && box.status !== "draft") {
    return { ok: false, error: t("sealOnlyDraft") }
  }
  if (params.targetState === "CLOSED" && box.status !== "open") {
    return { ok: false, error: t("closeOnlyOpen") }
  }

  const payloadText = buildBoxReceiptPayload(box, params.targetState)
  const verification = await verifyCommitteeGpgSignature({
    payloadText,
    detachedSignatureArmored: params.detachedSignatureArmored,
    publicKeyArmored: current.publicKeyArmored,
  })

  if (!verification.valid) {
    return {
      ok: false,
      error: verification.error ?? t("invalidGpgSignature"),
    }
  }

  const receipt: BoxReceipt = {
    state: params.targetState,
    digestHex: sha3Hex(payloadText),
    gpgSignature: params.detachedSignatureArmored.trim(),
    signerFingerprint: verification.signerFingerprint,
    declaredAlgorithm:
      current.declaredAlgorithmPolicy ?? verification.keyAlgorithm,
    signedAt: new Date().toISOString(),
  }

  const updated: BoxDoc =
    params.targetState === "SEALED"
      ? { ...box, status: "open", sealReceipt: receipt }
      : { ...box, status: "closed", closeReceipt: receipt }

  await boxes.item(box.id, box.id).replace(updated)
  return { ok: true }
}

export async function joinCommitteeWithInviteCode(
  rawCode: string,
  user: VoterSession
): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTranslations("committeeErrors")
  const normalized = rawCode.trim().toUpperCase()
  if (!normalized) {
    return { ok: false, error: t("enterInviteCode") }
  }

  const current = await getActiveCommittee()
  if (!current) {
    return { ok: false, error: t("noActiveCommitteeSetupFirst") }
  }

  if (
    current.leadId === user.oid ||
    current.members.some((m) => m.memberId === user.oid)
  ) {
    return { ok: true }
  }

  const inviteId = sha3Hex(normalized)
  const { committee } = await getContainers()

  let inviteDoc: CommitteeInviteDoc | undefined
  try {
    const { resource } = await committee
      .item(inviteId, inviteId)
      .read<CommitteeInviteDoc>()
    inviteDoc = resource
  } catch (err) {
    if (isCosmosNotFoundError(err)) {
      return { ok: false, error: t("invalidOrUsedInvite") }
    }
    throw err
  }

  if (!inviteDoc || inviteDoc.used) {
    return { ok: false, error: t("invalidOrUsedInvite") }
  }

  await committee.item(inviteId, inviteId).delete()

  const newMember: CommitteeMember = {
    memberId: user.oid,
    label: user.name || user.email || user.oid,
    role: "member",
  }

  await committee.items.upsert({
    ...current,
    members: [...current.members, newMember],
    updatedAt: new Date().toISOString(),
  })

  return { ok: true }
}
