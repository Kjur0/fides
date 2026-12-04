import "server-only"

import crypto from "node:crypto"
import {
  ConfidentialClientApplication,
  type AuthenticationResult,
} from "@azure/msal-node"
import { cookies } from "next/headers"

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

const TENANT_ID = requireEnv("ENTRA_TENANT_ID")
const CLIENT_ID = requireEnv("ENTRA_CLIENT_ID")
const CLIENT_SECRET = requireEnv("ENTRA_CLIENT_SECRET")
const SESSION_SECRET = requireEnv("SESSION_SECRET")

const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.trim()
export const REDIRECT_URI = `${APP_URL}/auth` || "http://localhost:3000/auth"

export const SESSION_COOKIE_NAME = "fides_session"
export const PKCE_COOKIE_NAME = "fides_pkce"

const SESSION_TTL_SECONDS = 60 * 60 * 2 // 2 hours
const PKCE_TTL_SECONDS = 60 * 10 // 10 minutes

export interface VoterSession {
  oid: string
  name: string
  email: string
  department?: string
  groups?: string[]
}

interface StoredSessionPayload extends VoterSession {
  exp: number
}

export interface PkceCookiePayload {
  verifier: string
  state: string
}

let cachedMsalApp: ConfidentialClientApplication | null = null

export function getMsalApp(): ConfidentialClientApplication {
  if (cachedMsalApp) return cachedMsalApp

  cachedMsalApp = new ConfidentialClientApplication({
    auth: {
      clientId: CLIENT_ID,
      authority: `https://login.microsoftonline.com/${TENANT_ID}`,
      clientSecret: CLIENT_SECRET,
    },
  })

  return cachedMsalApp
}

function signPayload(encodedBase64Url: string): string {
  return crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedBase64Url)
    .digest("base64url")
}

function verifySignature(encodedBase64Url: string, signature: string): boolean {
  const expected = signPayload(encodedBase64Url)
  const actualBuf = Buffer.from(signature, "utf8")
  const expectedBuf = Buffer.from(expected, "utf8")

  if (actualBuf.length !== expectedBuf.length) return false
  return crypto.timingSafeEqual(actualBuf, expectedBuf)
}

export async function extractVoterFromAuthResult(
  result: AuthenticationResult
): Promise<VoterSession> {
  const claims = (result.idTokenClaims ?? {}) as Record<string, unknown>

  const oid = String(claims.oid ?? result.account?.localAccountId ?? "").trim()
  if (!oid) {
    throw new Error("Entra ID token did not contain a valid oid claim.")
  }

  const name = String(claims.name ?? result.account?.name ?? "Student").trim()
  const email = String(
    claims.preferred_username ?? claims.email ?? result.account?.username ?? ""
  ).trim()

  let department =
    typeof claims.department === "string" && claims.department.trim()
      ? claims.department.trim()
      : undefined

  const groups = Array.isArray(claims.groups)
    ? claims.groups.filter((g): g is string => typeof g === "string")
    : undefined

  if (!department && result.accessToken) {
    try {
      const graphRes = await fetch(
        "https://graph.microsoft.com/v1.0/me?$select=department",
        {
          headers: { Authorization: `Bearer ${result.accessToken}` },
          cache: "no-store",
        }
      )
      if (graphRes.ok) {
        const profile = (await graphRes.json()) as {
          department?: string | null
        }
        if (profile.department && profile.department.trim()) {
          department = profile.department.trim()
        }
      }
    } catch {}
  }

  return {
    oid,
    name,
    email,
    ...(department ? { department } : {}),
    ...(groups ? { groups } : {}),
  }
}

export async function setPkceCookie(payload: PkceCookiePayload): Promise<void> {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  )
  const sig = signPayload(encoded)

  const cookieStore = await cookies()
  cookieStore.set(PKCE_COOKIE_NAME, `${encoded}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/auth",
    maxAge: PKCE_TTL_SECONDS,
  })
}

export async function consumePkceCookie(): Promise<PkceCookiePayload | null> {
  const cookieStore = await cookies()
  const raw = cookieStore.get(PKCE_COOKIE_NAME)?.value
  cookieStore.delete({ name: PKCE_COOKIE_NAME, path: "/auth" })

  if (!raw) return null
  const [encoded, sig] = raw.split(".")
  if (!encoded || !sig || !verifySignature(encoded, sig)) return null

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as PkceCookiePayload
    if (!parsed.verifier || !parsed.state) return null
    return parsed
  } catch {
    return null
  }
}

export async function createSessionCookie(user: VoterSession): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  const payload: StoredSessionPayload = { ...user, exp }
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  )
  const sig = signPayload(encoded)

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE_NAME, `${encoded}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/voting",
    maxAge: SESSION_TTL_SECONDS,
  })
}

export async function getVoterSession(): Promise<VoterSession | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (!token) return null

  const [encoded, sig] = token.split(".")
  if (!encoded || !sig || !verifySignature(encoded, sig)) return null

  try {
    const data = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as StoredSessionPayload

    if (!data.oid || data.exp <= Math.floor(Date.now() / 1000)) {
      return null
    }

    return {
      oid: data.oid,
      name: data.name,
      email: data.email,
      ...(data.department ? { department: data.department } : {}),
      ...(data.groups ? { groups: data.groups } : {}),
    }
  } catch {
    return null
  }
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete({ name: SESSION_COOKIE_NAME, path: "/voting" })
  cookieStore.delete({ name: PKCE_COOKIE_NAME, path: "/auth" })
}
