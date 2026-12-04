"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { claimCommitteeLeadAction } from "./actions"

export function SetupForm({
  userName,
  userEmail,
  hasExistingCommittee,
}: {
  userName: string
  userEmail: string
  hasExistingCommittee: boolean
}) {
  const t = useTranslations("committee")
  const tVoting = useTranslations("voting")
  const [code, setCode] = useState("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>{t("setupTitle")}</CardTitle>
        <CardDescription>
          {tVoting("loggedInAs")}{" "}
          <span className="font-medium text-foreground">{userName}</span> (
          {userEmail})
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="space-y-4">
          {hasExistingCommittee && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {t("resetOverwriteWarning")}
            </div>
          )}

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              setErrorMsg(null)
              startTransition(async () => {
                const res = await claimCommitteeLeadAction(code)
                if (res && !res.ok) {
                  setErrorMsg(res.error)
                }
              })
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="reset-code" className="text-sm font-medium">
                {t("resetCodeInputLabel")}
              </label>
              <Input
                id="reset-code"
                type="text"
                autoComplete="off"
                placeholder={t("resetCodePlaceholder")}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={isPending}
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={isPending || !code.trim()}
            >
              {t("claimLeadBtn")}
            </Button>
          </form>

          {errorMsg && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </p>
          )}
        </div>
      </CardContent>

      <CardFooter>
        <p className="text-xs text-muted-foreground">{t("setupFooter")}</p>
      </CardFooter>
    </Card>
  )
}
