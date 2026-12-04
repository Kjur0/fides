"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp"
import { Separator } from "@/components/ui/separator"
import {
  adminLogoutAction,
  createCommitteeResetCodeAction,
  requestAdminOtpAction,
  submitAdminOtpAction,
} from "./actions"

interface DbStats {
  boxesCount: number
  ballotsCount: number
  votersCount: number
  committeeCount: number
}

export function AdminPanel({
  authenticated,
  stats,
}: {
  authenticated: boolean
  stats: DbStats | null
}) {
  const t = useTranslations("admin")
  const tCommon = useTranslations("common")
  const [otp, setOtp] = useState("")
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [resetCode, setResetCode] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleVerify(codeValue: string) {
    if (codeValue.length !== 8 || isPending) return
    setErrorMsg(null)
    setStatusMsg(null)
    startTransition(async () => {
      const res = await submitAdminOtpAction(codeValue)
      setOtp("")
      if (!res.ok && res.error) setErrorMsg(res.error)
    })
  }

  if (!authenticated) {
    return (
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("otpDescription")}</CardDescription>
        </CardHeader>

        <CardContent>
          <div className="space-y-5">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isPending}
              onClick={() => {
                setErrorMsg(null)
                setStatusMsg(null)
                setOtp("")
                startTransition(async () => {
                  const res = await requestAdminOtpAction()
                  if (res.ok && res.message) setStatusMsg(res.message)
                })
              }}
            >
              {t("generateOtpBtn")}
            </Button>

            <form
              className="flex flex-col items-center space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                handleVerify(otp)
              }}
            >
              <InputOTP
                maxLength={8}
                pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
                value={otp}
                onChange={(val) => {
                  const cleaned = val
                    .replace(/[^A-Za-z0-9]/g, "")
                    .toUpperCase()
                    .slice(0, 8)
                  setOtp(cleaned)
                }}
                onComplete={(val: string) => {
                  const cleaned = val.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
                  if (cleaned.length === 8) {
                    handleVerify(cleaned)
                  }
                }}
                disabled={isPending}
                autoComplete="off"
              >
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                </InputOTPGroup>
                <InputOTPSeparator />
                <InputOTPGroup>
                  <InputOTPSlot index={4} />
                  <InputOTPSlot index={5} />
                  <InputOTPSlot index={6} />
                  <InputOTPSlot index={7} />
                </InputOTPGroup>
              </InputOTP>

              <Button
                type="submit"
                className="w-full"
                disabled={isPending || otp.length !== 8}
              >
                {t("loginBtn")}
              </Button>
            </form>

            {statusMsg && (
              <p className="text-center text-xs text-muted-foreground">
                {statusMsg}
              </p>
            )}
            {errorMsg && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {errorMsg}
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-xl">
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle>{t("panelTitle")}</CardTitle>
          <CardDescription>{t("panelDescription")}</CardDescription>
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              await adminLogoutAction()
            })
          }
        >
          {tCommon("signOut")}
        </Button>
      </CardHeader>

      <Separator />

      <CardContent>
        <div className="space-y-6 py-2">
          {stats && (
            <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">
                  {t("statsBoxes")}
                </p>
                <p className="text-2xl font-semibold">{stats.boxesCount}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">
                  {t("statsBallots")}
                </p>
                <p className="text-2xl font-semibold">{stats.ballotsCount}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">
                  {t("statsVoters")}
                </p>
                <p className="text-2xl font-semibold">{stats.votersCount}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-xs text-muted-foreground">
                  {t("statsCommittee")}
                </p>
                <p className="text-2xl font-semibold">{stats.committeeCount}</p>
              </div>
            </div>
          )}

          <div className="space-y-3 rounded-md border p-4">
            <div>
              <h3 className="text-sm font-medium">{t("resetTitle")}</h3>
              <p className="text-xs text-muted-foreground">
                {t("resetDescription")}
              </p>
            </div>

            <Button
              type="button"
              disabled={isPending}
              onClick={() => {
                setErrorMsg(null)
                startTransition(async () => {
                  const res = await createCommitteeResetCodeAction()
                  if (res.ok && res.code) {
                    setResetCode(res.code)
                  } else if (res.error) {
                    setErrorMsg(res.error)
                  }
                })
              }}
            >
              {t("generateResetBtn")}
            </Button>

            {resetCode && (
              <div className="rounded-md bg-muted p-3 font-mono text-sm">
                <p className="mb-1 text-xs text-muted-foreground">
                  {t("saveNowWarning")}
                </p>
                <p className="font-bold select-all">{resetCode}</p>
              </div>
            )}
          </div>
        </div>
      </CardContent>

      <CardFooter>
        <p className="text-xs text-muted-foreground">{t("footerNote")}</p>
      </CardFooter>
    </Card>
  )
}
