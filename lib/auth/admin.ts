import "server-only"

import crypto from "node:crypto"
import { cookies } from "next/headers"
import { getContainers } from "@/lib/db/cosmos"

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

const SESSION_SECRET = requireEnv("SESSION_SECRET")
export const ADMIN_BASE_PATH = "/admin"
export const ADMIN_COOKIE_NAME = "fides_admin_session"

const OTP_LENGTH = 8
const OTP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // unambiguous 32-char alphabet
const OTP_TTL_MS = 5 * 60 * 1000 // 5 minutes
const ADMIN_SESSION_TTL_SECONDS = 60 * 45 // 45 minutes

function sha3Hex(input: string): string {
  return crypto.createHash("sha3-256").update(input, "utf8").digest("hex")
}

function signToken(encoded: string): string {
  return crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encoded)
    .digest("base64url")
}

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function generateReadableOtp(length = OTP_LENGTH): string {
  const bytes = crypto.randomBytes(length)
  let out = ""
  for (let i = 0; i < length; i++) {
    out += OTP_ALPHABET[bytes[i] % OTP_ALPHABET.length]
  }
  return out
}

/**
 * Generates a fresh 8-char OTP, stores only its SHA3-256 hash in Cosmos DB,
 * and prints the plaintext OTP ONLY to server console / Azure log stream.
 */
export async function issueConsoleAdminOtp(): Promise<{
  expiresInSeconds: number
}> {
  const plaintextOtp = generateReadableOtp(OTP_LENGTH)
  const otpHashHex = sha3Hex(plaintextOtp)
  const expiresAt = Date.now() + OTP_TTL_MS

  const { admin } = await getContainers()
  await admin.items.upsert({
    id: "otp_challenge",
    otpHashHex,
    expiresAt,
  })

  console.info(
    `[FIDES ADMIN OTP] One-time code: ${plaintextOtp} (expires in 5m, 1 attempt)`
  )

  return { expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) }
}

/**
 * Single-retry verification: immediately deletes the stored OTP challenge
 * BEFORE checking the hash, so any wrong guess permanently burns the OTP.
 */
export async function verifyAndConsumeAdminOtp(
  submittedOtp: string
): Promise<boolean> {
  const normalized = submittedOtp.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
  if (normalized.length !== OTP_LENGTH) return false

  const { admin } = await getContainers()
  let stored: { id: string; otpHashHex: string; expiresAt: number } | undefined

  try {
    const { resource } = await admin
      .item("otp_challenge", "otp_challenge")
      .read<{ id: string; otpHashHex: string; expiresAt: number }>()
    stored = resource

    // Burn immediately on first attempt regardless of outcome
    await admin.item("otp_challenge", "otp_challenge").delete()
  } catch {
    return false
  }

  if (!stored || stored.expiresAt <= Date.now()) {
    return false
  }

  const submittedHash = sha3Hex(normalized)
  if (!safeEqualUtf8(submittedHash, stored.otpHashHex)) {
    return false
  }

  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SECONDS
  const encoded = Buffer.from(
    JSON.stringify({ role: "fides_admin", exp })
  ).toString("base64url")
  const sig = signToken(encoded)

  const cookieStore = await cookies()
  cookieStore.set(ADMIN_COOKIE_NAME, `${encoded}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: ADMIN_BASE_PATH,
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  })

  return true
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies()
  const raw = cookieStore.get(ADMIN_COOKIE_NAME)?.value
  if (!raw) return false

  const [encoded, sig] = raw.split(".")
  if (!encoded || !sig || !safeEqualUtf8(sig, signToken(encoded))) return false

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { role?: string; exp?: number }

    return (
      parsed.role === "fides_admin" &&
      typeof parsed.exp === "number" &&
      parsed.exp > Math.floor(Date.now() / 1000)
    )
  } catch {
    return false
  }
}

export async function clearAdminSession(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete({ name: ADMIN_COOKIE_NAME, path: ADMIN_BASE_PATH })
}

export async function generateCommitteeResetCode(): Promise<string> {
  const rawCode = `FIDES-RESET-${crypto.randomBytes(8).toString("hex").toUpperCase()}`
  const codeHashHex = sha3Hex(rawCode)

  const { admin } = await getContainers()
  await admin.items.upsert({
    id: "committee_reset",
    codeHashHex,
    createdAt: new Date().toISOString(),
  })

  return rawCode
}
