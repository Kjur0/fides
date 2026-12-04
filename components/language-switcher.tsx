"use client"

import { useTransition } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { setLocaleAction } from "@/app/_actions/locale"

export function LanguageSwitcher() {
  const locale = useLocale()
  const t = useTranslations("common")
  const [isPending, startTransition] = useTransition()

  function handleSelect(next: "pl" | "en") {
    if (next === locale) return
    startTransition(async () => {
      await setLocaleAction(next)
    })
  }

  return (
    <div
      role="group"
      aria-label={t("langLabel")}
      className="inline-flex items-center gap-1 rounded-md border bg-background p-0.5"
    >
      <Button
        type="button"
        size="sm"
        variant={locale === "pl" ? "secondary" : "ghost"}
        disabled={isPending}
        onClick={() => handleSelect("pl")}
      >
        PL
      </Button>
      <Button
        type="button"
        size="sm"
        variant={locale === "en" ? "secondary" : "ghost"}
        disabled={isPending}
        onClick={() => handleSelect("en")}
      >
        EN
      </Button>
    </div>
  )
}
