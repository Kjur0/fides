import { getVoterSession } from "@/lib/auth/msal"
import { getActiveCommittee } from "@/lib/auth/committee"
import { LoginRedirector } from "@/app/voting/login-redirector"
import { SetupForm } from "./setup-form"

export const dynamic = "force-dynamic"

export default async function CommitteeSetupPage() {
  const session = await getVoterSession()
  const existingCommittee = session ? await getActiveCommittee() : null

  if (!session) {
    return <LoginRedirector />
  }

  return (
    <SetupForm
      userName={session.name}
      userEmail={session.email}
      hasExistingCommittee={Boolean(existingCommittee)}
    />
  )
}
