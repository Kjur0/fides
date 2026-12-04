import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export default async function HomePage() {
  const t = await getTranslations("home")

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("signInPrompt")}</p>
            <Link
              href="/voting"
              className={buttonVariants({ className: "w-full" })}
            >
              {t("voteBtn")}
            </Link>
          </div>
        </CardContent>
        <CardFooter>
          <p className="text-xs text-muted-foreground">{t("footerNote")}</p>
        </CardFooter>
      </Card>
    </main>
  )
}
