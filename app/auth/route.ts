import { NextRequest, NextResponse } from "next/server"
import {
  getMsalApp,
  consumePkceCookie,
  extractVoterFromAuthResult,
  createSessionCookie,
  REDIRECT_URI,
} from "@/lib/auth/msal"

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get("code")
  const returnedState = searchParams.get("state")

  if (!code || !returnedState) {
    return NextResponse.redirect(new URL("/?error=auth_failed", request.url))
  }

  const pkce = await consumePkceCookie()
  if (!pkce) {
    return NextResponse.redirect(new URL("/?error=missing_pkce", request.url))
  }

  if (pkce.state !== returnedState) {
    return NextResponse.redirect(new URL("/?error=state_mismatch", request.url))
  }

  try {
    const msalApp = getMsalApp()
    const result = await msalApp.acquireTokenByCode({
      code,
      scopes: ["openid", "profile", "email", "User.Read"],
      redirectUri: REDIRECT_URI,
      codeVerifier: pkce.verifier,
    })

    const voter = await extractVoterFromAuthResult(result)
    await createSessionCookie(voter)

    const res = NextResponse.redirect(new URL("/voting", request.url))
    res.headers.set("Cache-Control", "no-store")
    return res
  } catch {
    return NextResponse.redirect(new URL("/?error=token_exchange", request.url))
  }
}
