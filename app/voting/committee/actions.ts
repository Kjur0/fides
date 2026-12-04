"use server"

import { revalidatePath } from "next/cache"
import { getTranslations } from "next-intl/server"
import { getVoterSession } from "@/lib/auth/msal"
import {
  createDraftBox,
  generateCommitteeInviteCode,
  getActiveCommittee,
  transitionBoxWithGpgReceipt,
  updateCommitteePublicKey,
} from "@/lib/auth/committee"
import {
  getContainers,
  isCosmosNotFoundError,
  type BallotDoc,
  type BoxDoc,
  type PublishedResultDoc,
} from "@/lib/db/cosmos"
import {
  sha3Hex,
  unsealBallotServerSide,
  verifyCommitteeGpgSignature,
} from "@/lib/crypto/pqc"
import { runStvTally, type StvOutcome } from "@/lib/tally/stv"

const COMMITTEE_PATH = "/voting/committee"

export async function saveCommitteeKeyAction(
  publicKeyArmored: string,
  declaredAlgorithmPolicy: string
) {
  const [tCommon, session] = await Promise.all([
    getTranslations("common"),
    getVoterSession(),
  ])
  if (!session) {
    return { ok: false as const, error: tCommon("missingEntraSession") }
  }

  const res = await updateCommitteePublicKey({
    leadOid: session.oid,
    publicKeyArmored,
    declaredAlgorithmPolicy,
  })
  if (res.ok) revalidatePath(COMMITTEE_PATH)
  return res
}

export async function createInviteCodeAction() {
  const [tCommon, session] = await Promise.all([
    getTranslations("common"),
    getVoterSession(),
  ])
  if (!session) {
    return { ok: false as const, error: tCommon("missingEntraSession") }
  }

  return generateCommitteeInviteCode(session.oid)
}

export async function createBoxAction(
  title: string,
  slug: string,
  seats: number,
  candidatesMultiline: string
) {
  const [tCommon, session] = await Promise.all([
    getTranslations("common"),
    getVoterSession(),
  ])
  if (!session) {
    return { ok: false as const, error: tCommon("missingEntraSession") }
  }

  const candidates = candidatesMultiline.split("\n")
  const res = await createDraftBox({
    leadOid: session.oid,
    title,
    slug,
    seats,
    candidates,
  })
  if (res.ok) revalidatePath(COMMITTEE_PATH)
  return res
}

export async function signAndTransitionBoxAction(
  boxId: string,
  targetState: "SEALED" | "CLOSED",
  detachedSignatureArmored: string
) {
  const [tCommon, session] = await Promise.all([
    getTranslations("common"),
    getVoterSession(),
  ])
  if (!session) {
    return { ok: false as const, error: tCommon("missingEntraSession") }
  }

  const res = await transitionBoxWithGpgReceipt({
    actorOid: session.oid,
    boxId,
    targetState,
    detachedSignatureArmored,
  })
  if (res.ok) revalidatePath(COMMITTEE_PATH)
  return res
}

export interface ComputedTallyPreview {
  boxId: string
  title: string
  candidates: string[]
  seats: number
  ballotsIssued: number
  ballotsSubmitted: number
  validBallots: number
  invalidBallots: number
  ballotsLost: number
  electedCandidates: string[]
  stvOutcome: StvOutcome
  tallyDigestHex: string
  signableProtocolPayload: string
}

function buildResultProtocolPayload(params: {
  boxId: string
  title: string
  seats: number
  candidates: string[]
  electedCandidates: string[]
  ballotsIssued: number
  ballotsSubmitted: number
  validBallots: number
  invalidBallots: number
  ballotsLost: number
  tallyDigestHex: string
}): string {
  return [
    "FIDES-PROTOCOL-v1",
    `STATE:TALLIED`,
    `BOX_ID:${params.boxId}`,
    `TITLE:${params.title}`,
    `SEATS:${params.seats}`,
    `CANDIDATES:${params.candidates.join("|")}`,
    `ELECTED:${params.electedCandidates.join("|")}`,
    `ISSUED:${params.ballotsIssued}`,
    `SUBMITTED:${params.ballotsSubmitted}`,
    `VALID:${params.validBallots}`,
    `INVALID:${params.invalidBallots}`,
    `LOST:${params.ballotsLost}`,
    `TALLY_DIGEST:${params.tallyDigestHex}`,
  ].join("\n")
}

export async function computeBoxTallyAction(
  boxId: string
): Promise<
  { ok: true; preview: ComputedTallyPreview } | { ok: false; error: string }
> {
  const [tCommon, tErr, session] = await Promise.all([
    getTranslations("common"),
    getTranslations("committeeErrors"),
    getVoterSession(),
  ])
  if (!session) {
    return { ok: false, error: tCommon("missingEntraSession") }
  }

  const committee = await getActiveCommittee()
  if (!committee || committee.leadId !== session.oid) {
    return { ok: false, error: tErr("onlyLeadCanDecryptAndTally") }
  }

  const { boxes, ballots, admin } = await getContainers()

  let box: BoxDoc | undefined
  try {
    const { resource } = await boxes.item(boxId, boxId).read<BoxDoc>()
    box = resource
  } catch (err) {
    if (isCosmosNotFoundError(err)) {
      return { ok: false, error: tErr("boxNotFound") }
    }
    throw err
  }

  if (!box || box.status !== "closed") {
    return { ok: false, error: tErr("boxMustBeClosedBeforeTally") }
  }

  const { resource: boxKeys } = await admin
    .item(`box_keys_${box.id}`, `box_keys_${box.id}`)
    .read<{ id: string; kemSecretKeyB64: string }>()

  if (!boxKeys?.kemSecretKeyB64) {
    return { ok: false, error: tErr("missingKemSecretKey") }
  }

  const { resources: encryptedBallots } = await ballots.items
    .query<BallotDoc>({
      query: "SELECT * FROM c WHERE c.boxId = @boxId",
      parameters: [{ name: "@boxId", value: box.id }],
    })
    .fetchAll()

  const validRankings: string[][] = []
  let invalidBallots = 0

  for (const b of encryptedBallots) {
    const unsealed = unsealBallotServerSide({
      boxId: box.id,
      expectedBallotId: b.id,
      passSignatureB64: b.passSignatureB64,
      passVerifyKeyB64: box.passVerifyKeyB64,
      kemSecretKeyB64: boxKeys.kemSecretKeyB64,
      kemCiphertextB64: b.kemCiphertextB64,
      ivB64: b.ivB64,
      authTagB64: b.authTagB64,
      ciphertextB64: b.ciphertextB64,
      allowedCandidates: box.candidates,
    })

    if (unsealed) {
      validRankings.push(unsealed.ranking)
    } else {
      invalidBallots++
    }
  }

  const ballotsSubmitted = encryptedBallots.length
  const validBallots = validRankings.length
  const ballotsLost = Math.max(0, box.ballotsIssued - ballotsSubmitted)
  const seats = Math.max(1, Math.min(box.seats ?? 1, box.candidates.length))

  const stvOutcome = runStvTally(box.candidates, validRankings, seats)

  const tallyDigestHex = sha3Hex(
    JSON.stringify({
      boxId: box.id,
      seats,
      candidates: box.candidates,
      electedCandidates: stvOutcome.electedCandidates,
      rounds: stvOutcome.rounds,
      ballotsIssued: box.ballotsIssued,
      ballotsSubmitted,
      validBallots,
      invalidBallots,
      ballotsLost,
    })
  )

  const signableProtocolPayload = buildResultProtocolPayload({
    boxId: box.id,
    title: box.title,
    seats,
    candidates: box.candidates,
    electedCandidates: stvOutcome.electedCandidates,
    ballotsIssued: box.ballotsIssued,
    ballotsSubmitted,
    validBallots,
    invalidBallots,
    ballotsLost,
    tallyDigestHex,
  })

  return {
    ok: true,
    preview: {
      boxId: box.id,
      title: box.title,
      candidates: box.candidates,
      seats,
      ballotsIssued: box.ballotsIssued,
      ballotsSubmitted,
      validBallots,
      invalidBallots,
      ballotsLost,
      electedCandidates: stvOutcome.electedCandidates,
      stvOutcome,
      tallyDigestHex,
      signableProtocolPayload,
    },
  }
}

export async function publishTalliedResultAction(params: {
  boxId: string
  detachedSignatureArmored: string
}) {
  const [tCommon, tErr, session] = await Promise.all([
    getTranslations("common"),
    getTranslations("committeeErrors"),
    getVoterSession(),
  ])
  if (!session) {
    return { ok: false as const, error: tCommon("missingEntraSession") }
  }

  const committee = await getActiveCommittee()
  if (!committee || committee.leadId !== session.oid) {
    return { ok: false as const, error: tErr("onlyLeadCanPublishResults") }
  }
  if (!committee.publicKeyActive || !committee.publicKeyArmored.trim()) {
    return { ok: false as const, error: tErr("activatePkFirst") }
  }

  const tallyRes = await computeBoxTallyAction(params.boxId)
  if (!tallyRes.ok) {
    return { ok: false as const, error: tallyRes.error }
  }

  const { preview } = tallyRes
  const verified = await verifyCommitteeGpgSignature({
    payloadText: preview.signableProtocolPayload,
    detachedSignatureArmored: params.detachedSignatureArmored,
    publicKeyArmored: committee.publicKeyArmored,
  })

  if (!verified.valid) {
    return {
      ok: false as const,
      error: tErr("invalidResultGpgSignature"),
    }
  }

  const { boxes, ballots, admin, results } = await getContainers()
  const { resource: box } = await boxes
    .item(params.boxId, params.boxId)
    .read<BoxDoc>()
  if (!box || box.status !== "closed") {
    return { ok: false as const, error: tErr("boxNoLongerClosed") }
  }

  const publishedDoc: PublishedResultDoc = {
    id: box.id,
    boxId: box.id,
    title: box.title,
    seats: preview.seats,
    candidates: box.candidates,
    electedCandidates: preview.electedCandidates,
    ballotsIssued: preview.ballotsIssued,
    ballotsSubmitted: preview.ballotsSubmitted,
    validBallots: preview.validBallots,
    invalidBallots: preview.invalidBallots,
    ballotsLost: preview.ballotsLost,
    tallyDigestHex: preview.tallyDigestHex,
    leadGpgSignature: params.detachedSignatureArmored.trim(),
    publishedAt: new Date().toISOString(),
  }

  await results.items.upsert(publishedDoc)

  await boxes.item(box.id, box.id).replace({
    ...box,
    status: "tallied",
  })

  try {
    await admin.item(`box_keys_${box.id}`, `box_keys_${box.id}`).delete()
  } catch {
    // ignore if already deleted
  }

  const { resources: encryptedBallots } = await ballots.items
    .query<BallotDoc>({
      query: "SELECT c.id, c.boxId FROM c WHERE c.boxId = @boxId",
      parameters: [{ name: "@boxId", value: box.id }],
    })
    .fetchAll()

  await Promise.all(
    encryptedBallots.map((b) => ballots.item(b.id, box.id).delete())
  )

  revalidatePath(COMMITTEE_PATH)
  revalidatePath("/results")
  return { ok: true as const }
}
