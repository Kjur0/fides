import { cookies, headers } from "next/headers"
import { getRequestConfig } from "next-intl/server"

export const SUPPORTED_LOCALES = ["pl", "en"] as const
type Locale = (typeof SUPPORTED_LOCALES)[number]

function resolveLocale(cookieVal?: string, acceptLang?: string | null): Locale {
  if (cookieVal === "pl" || cookieVal === "en") return cookieVal
  if (acceptLang?.toLowerCase().startsWith("en")) return "en"
  return "pl"
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies()
  const headerStore = await headers()

  const locale = resolveLocale(
    cookieStore.get("fides_locale")?.value,
    headerStore.get("accept-language")
  )

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  }
})
