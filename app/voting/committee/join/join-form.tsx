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
import { joinCommitteeAction } from "./actions"

export function JoinForm({
  userName,
  userEmail,
  hasActiveCommittee,
}: {
  userName: string
  userEmail: string
  hasActiveCommittee: boolean
}) {
  const t = useTranslations("committee")
  const tVoting = useTranslations("voting")
  const [code, setCode] = useState("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>{t("joinTitle")}</CardTitle>
        <CardDescription>
          {tVoting("loggedInAs")}{" "}
          <span className="font-medium text-foreground">{userName}</span> (
          {userEmail})
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="space-y-4">
          {!hasActiveCommittee ? (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {t("noActiveCommitteeSetupHint")}
            </p>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                setErrorMsg(null)
                startTransition(async () => {
                  const res = await joinCommitteeAction(code)
                  if (res && !res.ok) {
                    setErrorMsg(res.error)
                  }
                })
              }}
            >
              <div className="space-y-1.5">
                <label htmlFor="invite-code" className="text-sm font-medium">
                  {t("inviteCodeInputLabel")}
                </label>
                <Input
                  id="invite-code"
                  type="text"
                  autoComplete="off"
                  placeholder={t("inviteCodePlaceholder")}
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
                {t("joinSubmitBtn")}
              </Button>
            </form>
          )}

          {errorMsg && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </p>
          )}
        </div>
      </CardContent>

      <CardFooter>
        <p className="text-xs text-muted-foreground">{t("joinFooter")}</p>
      </CardFooter>
    </Card>
  )
}
