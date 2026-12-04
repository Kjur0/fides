"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import type { Route } from "next"
import { useLocale, useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import type { StoredLocalBallot } from "@/app/voting/voting-boxes"

export interface PublicOpenBox {
  id: string
  slug: string
  title: string
  candidatesCount: number
}

const PASS_PREFIX = "fides_ballot_pass_"
const LOCAL_PASS_EVENT = "fides-local-pass-change"

function subscribeStorage(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(LOCAL_PASS_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(LOCAL_PASS_EVENT, callback)
  }
}

function readAllHeldPassesSnapshot(): string {
  try {
    const entries: StoredLocalBallot[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (!key || !key.startsWith(PASS_PREFIX)) continue
      const raw = window.localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as StoredLocalBallot
      if (parsed && parsed.boxId && parsed.ballotNonceHex) {
        entries.push(parsed)
      }
    }
    entries.sort((a, b) => a.issuedAt.localeCompare(b.issuedAt))
    return JSON.stringify(entries)
  } catch {
    return "[]"
  }
}

function computeRequiredCooldownSec(ballotNonceHex: string): number {
  const byte = Number.parseInt(ballotNonceHex.slice(0, 2), 16)
  if (Number.isNaN(byte)) return 15
  return 12 + (byte % 7)
}

function HeldBallotItem({
  pass,
  openBox,
  nowMs,
}: {
  pass: StoredLocalBallot
  openBox: PublicOpenBox | undefined
  nowMs: number
}) {
  const locale = useLocale()
  const t = useTranslations("voteLobby")
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false)
  const secondsFormatter = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "second",
    unitDisplay: "long",
  })

  const issuedMs = Date.parse(pass.issuedAt)
  const cooldownSec = computeRequiredCooldownSec(pass.ballotNonceHex)
  const elapsedSec = Number.isNaN(issuedMs)
    ? cooldownSec
    : Math.max(0, Math.floor((nowMs - issuedMs) / 1000))
  const remainingSec = Math.max(0, cooldownSec - elapsedSec)

  const isSubmitted = Boolean(pass.submitted)
  const isBoxOpen = Boolean(openBox)
  const canEnterBooth =
    !isSubmitted && isBoxOpen && remainingSec === 0 && privacyConfirmed

  return (
    <div className="space-y-3 rounded-md border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{openBox?.title ?? pass.title}</span>
            <Badge variant="outline">
              {openBox?.candidatesCount ?? pass.candidates.length}{" "}
              {t("candidatesCount")}
            </Badge>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            {t("tokenLabel")} {pass.ballotNonceHex.slice(0, 12)}... ·{" "}
            {t("issuedAtLabel")}{" "}
            {new Date(pass.issuedAt).toLocaleTimeString(locale)}
          </p>
        </div>

        <Badge
          variant={
            isSubmitted
              ? "secondary"
              : !isBoxOpen
                ? "destructive"
                : remainingSec > 0
                  ? "outline"
                  : "default"
          }
        >
          {isSubmitted
            ? t("statusSubmitted")
            : !isBoxOpen
              ? t("statusClosed")
              : remainingSec > 0
                ? `${t("statusWaiting")} (${secondsFormatter.format(remainingSec)})`
                : t("statusReady")}
        </Badge>
      </div>

      {isSubmitted ? (
        <p className="text-xs text-muted-foreground">
          {t("alreadySubmittedDesc")}
        </p>
      ) : !isBoxOpen ? (
        <p className="text-xs text-destructive">{t("closedDesc")}</p>
      ) : (
        <>
          <Separator />

          <div className="space-y-3 rounded-md bg-muted/50 p-3 text-xs">
            <p className="font-medium text-foreground">
              {t("inconvenienceTitle")}
            </p>
            <p className="text-muted-foreground">
              {t("inconvenienceDescPrefix")}{" "}
              {secondsFormatter.format(cooldownSec)}{" "}
              {t("inconvenienceDescSuffix")}
            </p>

            {remainingSec > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono">
                  <span>{t("timeBuffer")}</span>
                  <span>
                    {t("secondsLeft")} {secondsFormatter.format(remainingSec)}
                  </span>
                </div>
                <progress
                  value={Math.min(cooldownSec, elapsedSec)}
                  max={cooldownSec}
                  className="h-1.5 w-full overflow-hidden rounded-full accent-foreground"
                />
              </div>
            ) : (
              <label className="flex cursor-pointer items-start gap-2 pt-1 text-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-border"
                  checked={privacyConfirmed}
                  onChange={(e) => setPrivacyConfirmed(e.target.checked)}
                />
                <span>{t("privacyCheckbox")}</span>
              </label>
            )}
          </div>

          <div className="flex justify-end">
            {canEnterBooth ? (
              <Link
                href={`/vote/${encodeURIComponent(openBox!.slug)}` as Route}
                className={buttonVariants({ size: "sm" })}
              >
                {t("enterBoothBtn")}
              </Link>
            ) : (
              <Button size="sm" disabled>
                {remainingSec > 0
                  ? `${t("unlocksInPrefix")} ${secondsFormatter.format(remainingSec)}`
                  : t("checkPrivacyBtn")}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function HeldBallotsLobby({
  openBoxes,
}: {
  openBoxes: PublicOpenBox[]
}) {
  const t = useTranslations("voteLobby")
  const rawSnapshot = useSyncExternalStore(
    subscribeStorage,
    readAllHeldPassesSnapshot,
    () => "__SSR__"
  )

  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  if (rawSnapshot === "__SSR__") {
    return (
      <p className="text-sm text-muted-foreground">{t("readingStorage")}</p>
    )
  }

  let heldPasses: StoredLocalBallot[] = []
  try {
    heldPasses = JSON.parse(rawSnapshot) as StoredLocalBallot[]
  } catch {
    heldPasses = []
  }

  if (heldPasses.length === 0) {
    return (
      <div className="space-y-3 rounded-md border border-dashed p-5 text-center">
        <p className="text-sm font-medium">{t("emptyTitle")}</p>
        <p className="text-xs text-muted-foreground">{t("emptyDesc")}</p>
        <Link href="/voting" className={buttonVariants({ size: "sm" })}>
          {t("goToVoting")}
        </Link>
      </div>
    )
  }

  const openBoxById = new Map(openBoxes.map((b) => [b.id, b]))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">
          {t("heldCardsCount")} ({heldPasses.length})
        </h3>
        <Badge variant="secondary">{t("isolatedMode")}</Badge>
      </div>

      <div className="space-y-4">
        {heldPasses.map((pass) => (
          <HeldBallotItem
            key={pass.boxId}
            pass={pass}
            openBox={openBoxById.get(pass.boxId)}
            nowMs={nowMs}
          />
        ))}
      </div>
    </div>
  )
}
