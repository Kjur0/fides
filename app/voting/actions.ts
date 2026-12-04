"use server"

import crypto from "node:crypto"
import { getTranslations } from "next-intl/server"
import { getVoterSession } from "@/lib/auth/msal"
import { checkVoterEligibility } from "@/lib/auth/eligibility"
import {
  getContainers,
  isCosmosNotFoundError,
  type BoxDoc,
  type VoterDoc,
} from "@/lib/db/cosmos"
import { signBallotPass } from "@/lib/crypto/pqc"

export interface IssuedBallotPass {
  boxId: string
  slug: string
  title: string
  candidates: string[]
  kemPublicKeyB64: string
  ballotNonceHex: string
  passSignatureB64: string
  issuedAt: string
}

export async function issueBallotPassAction(
  boxId: string
): Promise<
  { ok: true; pass: IssuedBallotPass } | { ok: false; error: string }
> {
  const [tCommon, tVoting] = await Promise.all([
    getTranslations("common"),
    getTranslations("voting"),
  ])

  const session = await getVoterSession()
  if (!session) {
    return { ok: false, error: tCommon("sessionExpired") }
  }

  const eligibility = await checkVoterEligibility(session)
  if (!eligibility.eligible) {
    return {
      ok: false,
      error: `${tVoting("ineligibleReasonPrefix")} ${eligibility.reason}`,
    }
  }

  const { boxes, voters, admin } = await getContainers()

  let box: BoxDoc | undefined
  try {
    const { resource } = await boxes.item(boxId, boxId).read<BoxDoc>()
    box = resource
  } catch (err) {
    if (isCosmosNotFoundError(err)) {
      return { ok: false, error: tVoting("boxNotFound") }
    }
    throw err
  }

  if (!box || box.status !== "open") {
    return { ok: false, error: tVoting("boxNotOpen") }
  }

  const { resource: boxKeys } = await admin
    .item(`box_keys_${boxId}`, `box_keys_${boxId}`)
    .read<{ id: string; passSignKeyB64: string }>()

  if (!boxKeys?.passSignKeyB64) {
    return { ok: false, error: tVoting("missingPassSignKey") }
  }

  try {
    const { resource: existingVoter, etag } = await voters
      .item(session.oid, session.oid)
      .read<VoterDoc>()

    if (existingVoter) {
      if (existingVoter.votedIn.includes(boxId)) {
        return {
          ok: false,
          error: tVoting("passAlreadyIssuedForAccount"),
        }
      }

      await voters.item(session.oid, session.oid).replace(
        {
          id: session.oid,
          votedIn: [...existingVoter.votedIn, boxId],
        },
        { accessCondition: { type: "IfMatch", condition: etag! } }
      )
    } else {
      await voters.items.create({
        id: session.oid,
        votedIn: [boxId],
      })
    }
  } catch (err) {
    if (isCosmosNotFoundError(err)) {
      await voters.items.create({
        id: session.oid,
        votedIn: [boxId],
      })
    } else {
      return {
        ok: false,
        error: tCommon("concurrentRequest"),
      }
    }
  }

  await boxes.item(box.id, box.id).replace({
    ...box,
    ballotsIssued: (box.ballotsIssued ?? 0) + 1,
  })

  const ballotNonceHex = crypto.randomBytes(32).toString("hex")
  const passSignatureB64 = signBallotPass({
    boxId: box.id,
    ballotNonceHex,
    passSignKeyB64: boxKeys.passSignKeyB64,
  })

  return {
    ok: true,
    pass: {
      boxId: box.id,
      slug: box.slug,
      title: box.title,
      candidates: box.candidates,
      kemPublicKeyB64: box.kemPublicKeyB64,
      ballotNonceHex,
      passSignatureB64,
      issuedAt: new Date().toISOString(),
    },
  }
}
