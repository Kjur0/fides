import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { getVoterSession } from "@/lib/auth/msal"
import {
  buildBoxReceiptPayload,
  getActiveCommittee,
} from "@/lib/auth/committee"
import { getContainers, type BoxDoc } from "@/lib/db/cosmos"
import { LoginRedirector } from "@/app/voting/login-redirector"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { CommitteeDashboard } from "./committee-dashboard"

export const dynamic = "force-dynamic"

export default async function CommitteePage() {
  const session = await getVoterSession()
  if (!session) {
    return <LoginRedirector />
  }

  const [t, committee, { boxes }] = await Promise.all([
    getTranslations("committee"),
    getActiveCommittee(),
    getContainers(),
  ])

  const isLead = committee?.leadId === session.oid
  const isMember =
    isLead ||
    Boolean(committee?.members.some((m) => m.memberId === session.oid))

  if (!committee || !isMember) {
    return (
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <CardTitle>{t("noAccessTitle")}</CardTitle>
          <CardDescription>
            {t("noAccessDescPrefix")} {session.email} {t("noAccessDescSuffix")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <Link href="/voting/committee/join" className={buttonVariants()}>
              {t("joinByInviteBtn")}
            </Link>
            <Link
              href="/voting/committee/new"
              className={buttonVariants({ variant: "outline" })}
            >
              {t("initNewCommitteeBtn")}
            </Link>
          </div>
        </CardContent>
      </Card>
    )
  }

  const { resources: boxList } = await boxes.items
    .query<BoxDoc>("SELECT * FROM c ORDER BY c.createdAt DESC")
    .fetchAll()

  const boxesWithPayloads = boxList.map((b) => ({
    ...b,
    nextReceiptPayload:
      b.status === "draft"
        ? buildBoxReceiptPayload(b, "SEALED")
        : b.status === "open"
          ? buildBoxReceiptPayload(b, "CLOSED")
          : null,
  }))

  return (
    <CommitteeDashboard
      session={session}
      committee={committee}
      isLead={isLead}
      boxes={boxesWithPayloads}
    />
  )
}
