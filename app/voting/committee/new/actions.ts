"use server"

import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getVoterSession } from "@/lib/auth/msal"
import { resetCommitteeWithCode } from "@/lib/auth/committee"

export async function claimCommitteeLeadAction(resetCode: string) {
  const [tCommon, session] = await Promise.all([
    getTranslations("common"),
    getVoterSession(),
  ])
  if (!session) {
    return {
      ok: false,
      error: tCommon("sessionExpired"),
    }
  }

  const result = await resetCommitteeWithCode(resetCode, session)
  if (!result.ok) {
    return result
  }

  redirect("/voting/committee")
}
