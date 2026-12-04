import { NextRequest, NextResponse } from "next/server"
import { clearSessionCookie } from "@/lib/auth/msal"

export async function GET(request: NextRequest) {
  await clearSessionCookie()

  const res = NextResponse.redirect(new URL("/", request.url))
  res.headers.set("Cache-Control", "no-store")
  return res
}
