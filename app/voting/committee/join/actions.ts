"use server"

import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getVoterSession } from "@/lib/auth/msal"
import { joinCommitteeWithInviteCode } from "@/lib/auth/committee"

export async function joinCommitteeAction(inviteCode: string) {
  const [tCommon, session] = await Promise.all([
    getTranslations("common"),
    getVoterSession(),
  ])
  if (!session) {
    return {
      ok: false as const,
      error: tCommon("sessionExpired"),
    }
  }

  const res = await joinCommitteeWithInviteCode(inviteCode, session)
  if (!res.ok) {
    return res
  }

  redirect("/voting/committee")
}
