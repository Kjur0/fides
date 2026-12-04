"use server"

import { redirect } from "next/navigation"
import { CryptoProvider } from "@azure/msal-node"
import {
  getMsalApp,
  REDIRECT_URI,
  setPkceCookie,
  clearSessionCookie,
} from "@/lib/auth/msal"
import type { Route } from "next"

const cryptoProvider = new CryptoProvider()

export async function invokeLogin() {
  const { verifier, challenge } = await cryptoProvider.generatePkceCodes()
  const state = cryptoProvider.createNewGuid()

  await setPkceCookie({ verifier, state })

  const msalApp = getMsalApp()
  const authUrl = await msalApp.getAuthCodeUrl({
    scopes: ["openid", "profile", "email", "User.Read"],
    redirectUri: REDIRECT_URI,
    codeChallenge: challenge,
    codeChallengeMethod: "S256",
    state,
    prompt: "select_account",
  })

  redirect(authUrl as Route)
}

export async function logout() {
  await clearSessionCookie()
  redirect("/")
}
