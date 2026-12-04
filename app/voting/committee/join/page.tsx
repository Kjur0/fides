import { redirect } from "next/navigation"
import { getVoterSession } from "@/lib/auth/msal"
import { getActiveCommittee } from "@/lib/auth/committee"
import { LoginRedirector } from "@/app/voting/login-redirector"
import { JoinForm } from "./join-form"

export const dynamic = "force-dynamic"

export default async function JoinCommitteePage() {
  const session = await getVoterSession()

  if (!session) {
    return <LoginRedirector />
  }

  const committee = await getActiveCommittee()
  const alreadyInCommittee = Boolean(
    committee &&
    (committee.leadId === session.oid ||
      committee.members.some((m) => m.memberId === session.oid))
  )

  if (alreadyInCommittee) {
    redirect("/voting/committee")
  }

  return (
    <JoinForm
      userName={session.name}
      userEmail={session.email}
      hasActiveCommittee={Boolean(committee)}
    />
  )
}
