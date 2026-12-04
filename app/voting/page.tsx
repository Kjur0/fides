import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { getVoterSession } from "@/lib/auth/msal"
import { getCommitteeRoleForUser } from "@/lib/auth/committee"
import { checkVoterEligibility } from "@/lib/auth/eligibility"
import {
  getContainers,
  isCosmosNotFoundError,
  type BoxDoc,
  type VoterDoc,
} from "@/lib/db/cosmos"
import { logout } from "@/app/auth/actions"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { LoginRedirector } from "./login-redirector"
import { VotingBoxes, type OpenBoxSummary } from "./voting-boxes"

export const dynamic = "force-dynamic"

export default async function VotingPage() {
  const session = await getVoterSession()

  if (!session) {
    return <LoginRedirector />
  }

  const [tVoting, tCommon, committeeRole, eligibility, containers] =
    await Promise.all([
      getTranslations("voting"),
      getTranslations("common"),
      getCommitteeRoleForUser(session.oid),
      checkVoterEligibility(session),
      getContainers(),
    ])

  const [{ resources: rawOpenBoxes }, votedBoxIds] = await Promise.all([
    containers.boxes.items
      .query<BoxDoc>({
        query:
          "SELECT * FROM c WHERE c.status = @status ORDER BY c.createdAt DESC",
        parameters: [{ name: "@status", value: "open" }],
      })
      .fetchAll(),
    (async () => {
      try {
        const { resource } = await containers.voters
          .item(session.oid, session.oid)
          .read<VoterDoc>()
        return resource?.votedIn ?? []
      } catch (err) {
        if (isCosmosNotFoundError(err)) return []
        throw err
      }
    })(),
  ])

  const openBoxes: OpenBoxSummary[] = rawOpenBoxes.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    candidatesCount: b.candidates.length,
  }))

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle>{tVoting("title")}</CardTitle>
          <CardDescription>
            {tVoting("loggedInAs")}{" "}
            <span className="font-medium text-foreground">{session.name}</span>
          </CardDescription>
        </div>
        <form action={logout}>
          <Button type="submit" variant="ghost" size="sm">
            {tCommon("signOut")}
          </Button>
        </form>
      </CardHeader>

      <Separator />

      <CardContent>
        <div className="space-y-5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">
                {tVoting("emailAndClassLabel")}
              </p>
              <p className="font-mono text-xs">
                {session.email}
                {session.department ? ` · ${session.department}` : ""}
              </p>
            </div>

            <Badge variant={eligibility.eligible ? "secondary" : "destructive"}>
              {eligibility.eligible
                ? tVoting("eligibleBadge")
                : tVoting("ineligibleBadge")}
            </Badge>
          </div>

          <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            {eligibility.reason}
          </p>

          {committeeRole && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/50 p-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium">
                    {tVoting("committeeHeading")}
                  </p>
                  <Badge variant="outline">
                    {committeeRole === "lead"
                      ? tVoting("roleLead")
                      : tVoting("roleMember")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {tVoting("committeeDesc")}
                </p>
              </div>
              <Link
                href="/voting/committee"
                className={buttonVariants({ size: "sm" })}
              >
                {tVoting("committeePanelBtn")}
              </Link>
            </div>
          )}

          <Separator />

          <VotingBoxes
            eligible={eligibility.eligible}
            openBoxes={openBoxes}
            votedBoxIds={votedBoxIds}
          />
        </div>
      </CardContent>

      <CardFooter>
        <p className="text-xs text-muted-foreground">{tVoting("footerNote")}</p>
      </CardFooter>
    </Card>
  )
}
