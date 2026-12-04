"use client"

import { useEffect, useRef } from "react"
import { useTranslations } from "next-intl"
import { invokeLogin } from "@/app/auth/actions"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function LoginRedirector() {
  const t = useTranslations("voting")
  const triggered = useRef(false)

  useEffect(() => {
    if (triggered.current) return
    triggered.current = true
    void invokeLogin()
  }, [])

  return (
    <Card className="w-full max-w-md text-center">
      <CardHeader>
        <CardTitle>{t("verifyingIdentityTitle")}</CardTitle>
        <CardDescription>{t("redirectingToEntra")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          type="submit"
          variant="outline"
          className="w-full"
          onClick={() => invokeLogin()}
        >
          {t("manualLoginBtn")}
        </Button>
      </CardContent>
    </Card>
  )
}
