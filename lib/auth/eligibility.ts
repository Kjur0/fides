import "server-only"

import { getTranslations } from "next-intl/server"
import {
  getContainers,
  isCosmosNotFoundError,
  type VoterOverrideDoc,
} from "@/lib/db/cosmos"
import type { VoterSession } from "@/lib/auth/msal"

const STUDENT_DEPT_REGEX = /^[A-Z]{2,6}_(\d{4})_1([tl])([abcdm])\d?$/i
const STUDENTS_GROUP_ID = process.env.ENTRA_STUDENTS_GROUP_ID?.trim()

export interface EligibilityResult {
  eligible: boolean
  source:
    "override_allow" | "override_deny" | "group" | "department" | "ineligible"
  reason: string
}

type EligibilityTranslator = Awaited<
  ReturnType<typeof getTranslations<"eligibility">>
>

export function evaluateDepartmentActive(
  department: string | undefined,
  t: EligibilityTranslator,
  now = new Date()
): { valid: boolean; detail: string } {
  if (!department) {
    return {
      valid: false,
      detail: t("missingDepartment"),
    }
  }

  const trimmed = department.trim()
  const match = STUDENT_DEPT_REGEX.exec(trimmed)
  if (!match) {
    return {
      valid: false,
      detail: t("invalidDepartmentFormat", { department: trimmed }),
    }
  }

  const startYear = Number(match[1])
  const track = match[2].toLowerCase() // 'l' = 4-year, 't' = 5-year
  const durationYears = track === "t" ? 5 : 4
  const graduationYear = startYear + durationYears

  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1

  if (Number.isNaN(startYear)) {
    return {
      valid: false,
      detail: t("invalidDepartmentYear", { department: trimmed }),
    }
  }

  if (currentYear < startYear) {
    return {
      valid: false,
      detail: t("notStartedYet", { startYear }),
    }
  }

  if (
    currentYear > graduationYear ||
    (currentYear === graduationYear && currentMonth > 8)
  ) {
    return {
      valid: false,
      detail: t("graduated", {
        department: trimmed,
        years: durationYears,
        graduationYear,
      }),
    }
  }

  return {
    valid: true,
    detail: t("activeStudent", {
      department: trimmed,
      years: durationYears,
      endYear: graduationYear,
    }),
  }
}

export async function checkVoterEligibility(
  session: VoterSession
): Promise<EligibilityResult> {
  const [{ voterOverrides }, t] = await Promise.all([
    getContainers(),
    getTranslations("eligibility"),
  ])

  try {
    const { resource } = await voterOverrides
      .item(session.oid, session.oid)
      .read<VoterOverrideDoc>()

    if (resource) {
      if (resource.allowed) {
        return {
          eligible: true,
          source: "override_allow",
          reason: resource.reason || t("overrideAllowed"),
        }
      }
      return {
        eligible: false,
        source: "override_deny",
        reason: resource.reason || t("overrideBlocked"),
      }
    }
  } catch (err) {
    if (!isCosmosNotFoundError(err)) throw err
  }

  if (STUDENTS_GROUP_ID && session.groups?.includes(STUDENTS_GROUP_ID)) {
    return {
      eligible: true,
      source: "group",
      reason: t("activeStudentGeneric"),
    }
  }

  const deptCheck = evaluateDepartmentActive(session.department, t)
  if (deptCheck.valid) {
    return {
      eligible: true,
      source: "department",
      reason: deptCheck.detail,
    }
  }

  return {
    eligible: false,
    source: "ineligible",
    reason: deptCheck.detail,
  }
}
