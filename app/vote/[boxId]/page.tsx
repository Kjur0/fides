import Link from "next/link"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getContainers, type BoxDoc } from "@/lib/db/cosmos"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { BoothForm } from "./booth-form"

export const dynamic = "force-dynamic"

export default async function BallotBoothPage({
  params,
}: {
  params: Promise<{ boxId: string }>
}) {
  const [{ boxId }, t, tCommittee, { boxes }] = await Promise.all([
    params,
    getTranslations("booth"),
    getTranslations("committee"),
    getContainers(),
  ])

  const { resources } = await boxes.items
    .query<BoxDoc>({
      query: "SELECT * FROM c WHERE c.slug = @slug",
      parameters: [{ name: "@slug", value: boxId }],
    })
    .fetchAll()

  const box = resources[0]
  if (!box) {
    notFound()
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle>{box.title}</CardTitle>
          <CardDescription>{t("headerSubtitle")}</CardDescription>
        </div>
        <Link
          href="/vote"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {t("backToLobby")}
        </Link>
      </CardHeader>

      <Separator />

      <CardContent>
        <div className="space-y-5 py-2">
          {box.status !== "open" ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive">
              {t("boxStateClosedPrefix")} {tCommittee(`status_${box.status}`)}{" "}
              {t("boxStateClosedSuffix")}
            </div>
          ) : (
            <BoothForm
              boxId={box.id}
              boxTitle={box.title}
              seats={box.seats ?? 1}
              candidates={box.candidates}
              kemPublicKeyB64={box.kemPublicKeyB64}
            />
          )}
        </div>
      </CardContent>

      <CardFooter>
        <p className="text-xs text-muted-foreground">{t("footerNote")}</p>
      </CardFooter>
    </Card>
  )
}
