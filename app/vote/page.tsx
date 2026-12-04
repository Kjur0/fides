import Link from "next/link"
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
import { HeldBallotsLobby, type PublicOpenBox } from "./held-ballots-lobby"

export const dynamic = "force-dynamic"

export default async function VoteLobbyPage() {
  const [t, tCommon, { boxes }] = await Promise.all([
    getTranslations("voteLobby"),
    getTranslations("common"),
    getContainers(),
  ])

  const { resources: rawOpenBoxes } = await boxes.items
    .query<BoxDoc>({
      query:
        "SELECT * FROM c WHERE c.status = @status ORDER BY c.createdAt DESC",
      parameters: [{ name: "@status", value: "open" }],
    })
    .fetchAll()

  const openBoxes: PublicOpenBox[] = rawOpenBoxes.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    candidatesCount: b.candidates.length,
  }))

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("subtitle")}</CardDescription>
        </div>
        <Link
          href="/voting"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {tCommon("votingPoint")}
        </Link>
      </CardHeader>

      <Separator />

      <CardContent>
        <div className="space-y-5 py-2">
          <HeldBallotsLobby openBoxes={openBoxes} />
        </div>
      </CardContent>

      <CardFooter>
        <p className="text-xs text-muted-foreground">{t("footerNote")}</p>
      </CardFooter>
    </Card>
  )
}
