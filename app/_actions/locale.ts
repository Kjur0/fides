"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"

export async function setLocaleAction(locale: "pl" | "en") {
  if (locale !== "pl" && locale !== "en") return
  const cookieStore = await cookies()
  cookieStore.set("fides_locale", locale, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  })
  revalidatePath("/", "layout")
}
