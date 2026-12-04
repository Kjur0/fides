"use server"

import { revalidatePath } from "next/cache"
import { getTranslations } from "next-intl/server"
import {
  ADMIN_BASE_PATH,
  clearAdminSession,
  generateCommitteeResetCode,
  isAdminAuthenticated,
  issueConsoleAdminOtp,
  verifyAndConsumeAdminOtp,
} from "@/lib/auth/admin"

export async function requestAdminOtpAction() {
  const [tAdmin, { expiresInSeconds }] = await Promise.all([
    getTranslations("admin"),
    issueConsoleAdminOtp(),
  ])
  return {
    ok: true,
    message: tAdmin("otpPrintedMessage", { seconds: expiresInSeconds }),
  }
}

export async function submitAdminOtpAction(otp: string) {
  const [tAdmin, valid] = await Promise.all([
    getTranslations("admin"),
    verifyAndConsumeAdminOtp(otp),
  ])
  if (!valid) {
    return {
      ok: false,
      error: tAdmin("invalidOrExpiredOtp"),
    }
  }
  revalidatePath(ADMIN_BASE_PATH)
  return { ok: true }
}

export async function createCommitteeResetCodeAction() {
  const tAdmin = await getTranslations("admin")
  if (!(await isAdminAuthenticated())) {
    return { ok: false, error: tAdmin("missingAdminSession") }
  }
  const code = await generateCommitteeResetCode()
  return { ok: true, code }
}

export async function adminLogoutAction() {
  await clearAdminSession()
  revalidatePath(ADMIN_BASE_PATH)
}
