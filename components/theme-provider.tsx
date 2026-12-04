"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes"
import { useTranslations } from "next-intl"
import { Button } from "./ui/button"

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  )
}

const emptySubscribe = () => () => {}

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  const t = useTranslations("common")
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  const current = mounted ? (theme ?? "system") : "system"

  return (
    <div
      role="group"
      aria-label={t("themeLabel")}
      className="inline-flex items-center gap-1 rounded-md border bg-background p-0.5"
    >
      <Button
        type="button"
        size="sm"
        variant={current === "light" ? "secondary" : "ghost"}
        onClick={() => setTheme("light")}
      >
        {t("themeLight")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={current === "dark" ? "secondary" : "ghost"}
        onClick={() => setTheme("dark")}
      >
        {t("themeDark")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={current === "system" ? "secondary" : "ghost"}
        onClick={() => setTheme("system")}
      >
        {t("themeSystem")}
      </Button>
    </div>
  )
}
