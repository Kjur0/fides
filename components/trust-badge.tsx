import { Badge } from "@/components/ui/badge"
import { useTranslations } from "next-intl"

export function TrustBadge() {
  const t = useTranslations("common")
  const buildHash = process.env.NEXT_PUBLIC_BUILD_HASH ?? "untracked"
  const mode = process.env.NODE_ENV ?? "development"
  const isProd = mode === "production"

  return (
    <footer className="mt-auto border-t bg-background/80 py-3 text-center text-xs text-muted-foreground backdrop-blur-sm">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-2 px-4">
        <span className="font-medium text-foreground">fides</span>
        <Badge variant="outline">
          {t("sourceLabel")}: {buildHash}
        </Badge>
        <Badge variant={isProd ? "secondary" : "destructive"}>
          {t("runtimeLabel")}: {mode}
        </Badge>
      </div>
    </footer>
  )
}
