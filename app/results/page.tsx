import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { getContainers, type PublishedResultDoc } from "@/lib/db/cosmos"
import { getActiveCommittee } from "@/lib/auth/committee"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"

export const dynamic = "force-dynamic"

export default async function PublicResultsPage() {
  const [t, tCommon, { results }, committee, locale] = await Promise.all([
    getTranslations("results"),
    getTranslations("common"),
    getContainers(),
    getActiveCommittee(),
    getLocale(),
  ])

  const { resources: published } = await results.items
    .query<PublishedResultDoc>("SELECT * FROM c ORDER BY c.publishedAt DESC")
    .fetchAll()

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 p-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Link
          href="/"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {tCommon("home")}
        </Link>
      </div>

      {published.length === 0 ? (
        <Card>
          <CardContent>
            <div className="py-6 text-center text-sm text-muted-foreground">
              {t("empty")}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {published.map((res) => {
            const seatCount = res.seats ?? res.electedCandidates.length ?? 1
            return (
              <Card key={res.id}>
                <CardHeader className="flex flex-row items-start justify-between">
                  <div>
                    <CardTitle>{res.title}</CardTitle>
                    <CardDescription>
                      {t("seatsLabel")} {seatCount} · {t("publishedAtLabel")}{" "}
                      {new Date(res.publishedAt).toLocaleString(locale)}
                    </CardDescription>
                  </div>
                  <Badge variant="secondary">{t("verifiedBadge")}</Badge>
                </CardHeader>

                <Separator />

                <CardContent>
                  <div className="space-y-4 py-2 text-sm">
                    <div className="space-y-1.5">
                      <p className="font-medium">
                        {t("electedCandidates")} ({res.electedCandidates.length}
                        /{seatCount}):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {res.electedCandidates.map((name) => (
                          <Badge key={name} variant="default">
                            {name}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-md border p-3 text-center text-xs sm:grid-cols-5">
                      <div>
                        <p className="text-muted-foreground">{t("issued")}</p>
                        <p className="text-base font-semibold">
                          {res.ballotsIssued}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">
                          {t("submitted")}
                        </p>
                        <p className="text-base font-semibold">
                          {res.ballotsSubmitted}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">{t("valid")}</p>
                        <p className="text-base font-semibold">
                          {res.validBallots}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">{t("invalid")}</p>
                        <p className="text-base font-semibold">
                          {res.invalidBallots}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">{t("lost")}</p>
                        <p className="text-base font-semibold">
                          {res.ballotsLost}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <p className="font-medium">{t("digestLabel")}</p>
                      <p className="rounded-md bg-muted p-2 font-mono break-all">
                        {res.tallyDigestHex}
                      </p>
                    </div>

                    <details className="rounded-md border p-3 text-xs">
                      <summary className="cursor-pointer font-medium">
                        {t("signatureSummary")}
                      </summary>
                      <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-2 font-mono">
                        {res.leadGpgSignature}
                      </pre>
                    </details>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {committee?.publicKeyActive && committee.publicKeyArmored && (
        <Card>
          <CardHeader>
            <CardTitle>{t("publicKeyTitle")}</CardTitle>
            <CardDescription>{t("publicKeyDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">
              {committee.publicKeyArmored}
            </pre>
          </CardContent>
        </Card>
      )}
    </main>
  )
}
