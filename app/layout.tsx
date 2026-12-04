import type { Metadata } from "next"
import { Geist, Geist_Mono, Roboto_Slab } from "next/font/google"

import "./globals.css"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getMessages, getTranslations } from "next-intl/server"
import { ThemeProvider, ThemeSwitcher } from "@/components/theme-provider"
import { TrustBadge } from "@/components/trust-badge"
import { LanguageSwitcher } from "@/components/language-switcher"
import { cn } from "@/lib/utils"

const robotoSlab = Roboto_Slab({ subsets: ["latin"], variable: "--font-serif" })

const fontSans = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
})

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home")
  return {
    title: "fides",
    description: t("metadataDescription"),
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()])

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontSans.variable,
        fontMono.variable,
        "font-serif",
        robotoSlab.variable
      )}
    >
      <body className="flex min-h-screen flex-col antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <header className="flex flex-wrap items-center justify-end gap-3 border-b px-4 py-2">
              <ThemeSwitcher />
              <LanguageSwitcher />
            </header>
            <main className="flex flex-1 items-center justify-center p-4">
              {children}
            </main>
            <TrustBadge />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
