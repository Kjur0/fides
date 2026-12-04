"use client"

import { useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  getBallotStorageKey,
  type StoredLocalBallot,
} from "@/app/voting/voting-boxes"
import { sealBallotClientSide } from "@/lib/crypto/seal-ballot"
import { castBallotAction } from "./actions"

const LOCAL_PASS_EVENT = "fides-local-pass-change"

function subscribePass(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(LOCAL_PASS_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(LOCAL_PASS_EVENT, callback)
  }
}

function readPassRaw(boxId: string): string | null {
  try {
    return window.localStorage.getItem(getBallotStorageKey(boxId))
  } catch {
    return null
  }
}

export function BoothForm({
  boxId,
  boxTitle,
  seats,
  candidates,
  kemPublicKeyB64,
}: {
  boxId: string
  boxTitle: string
  seats: number
  candidates: string[]
  kemPublicKeyB64: string
}) {
  const t = useTranslations("booth")

  const rawStored = useSyncExternalStore(
    subscribePass,
    () => readPassRaw(boxId),
    () => "__SSR__"
  )

  const [ranking, setRanking] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [receiptId, setReceiptId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (rawStored === "__SSR__") {
    return <p className="text-sm text-muted-foreground">{t("verifyingPass")}</p>
  }

  let storedPass: StoredLocalBallot | null = null
  if (rawStored) {
    try {
      storedPass = JSON.parse(rawStored) as StoredLocalBallot
    } catch {
      storedPass = null
    }
  }

  if (receiptId || storedPass?.submitted) {
    return (
      <div className="space-y-4 rounded-md border p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">{t("submittedTitle")}</p>
          <Badge variant="secondary">{t("submittedBadge")}</Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("submittedDescPrefix")}{" "}
          <span className="font-medium text-foreground">{boxTitle}</span>{" "}
          {t("submittedDescSuffix")}
        </p>
        {receiptId && (
          <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs">
            {t("receiptLabel")} <span className="font-bold">{receiptId}</span>
          </p>
        )}
        <Link href="/vote" className={buttonVariants({ size: "sm" })}>
          {t("backToCardsBtn")}
        </Link>
      </div>
    )
  }

  if (
    !storedPass ||
    !storedPass.ballotNonceHex ||
    !storedPass.passSignatureB64
  ) {
    return (
      <div className="space-y-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-xs">
        <p className="font-medium text-destructive">{t("lostTitle")}</p>
        <p className="text-muted-foreground">{t("lostDesc")}</p>
        <Link
          href="/voting"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {t("checkStatusBtn")}
        </Link>
      </div>
    )
  }

  const unranked = candidates.filter((c) => !ranking.includes(c))

  function addPreference(candidate: string) {
    if (ranking.includes(candidate)) return
    setRanking((prev) => [...prev, candidate])
  }

  function moveUp(index: number) {
    if (index <= 0) return
    setRanking((prev) => {
      const next = [...prev]
      ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
      return next
    })
  }

  function moveDown(index: number) {
    if (index >= ranking.length - 1) return
    setRanking((prev) => {
      const next = [...prev]
      ;[next[index], next[index + 1]] = [next[index + 1], next[index]]
      return next
    })
  }

  function removePreference(candidate: string) {
    setRanking((prev) => prev.filter((c) => c !== candidate))
  }

  async function handleCastBallot() {
    if (!storedPass || ranking.length === 0 || submitting) return
    setSubmitting(true)
    setErrorMsg(null)

    try {
      const sealed = await sealBallotClientSide({
        boxId,
        ballotNonceHex: storedPass.ballotNonceHex,
        kemPublicKeyB64,
        ranking,
      })

      const res = await castBallotAction({
        boxId,
        ballotNonceHex: storedPass.ballotNonceHex,
        passSignatureB64: storedPass.passSignatureB64,
        ...sealed,
      })

      if (!res.ok) {
        if (res.alreadyCast) {
          window.localStorage.setItem(
            getBallotStorageKey(boxId),
            JSON.stringify({
              ...storedPass,
              ballotNonceHex: "",
              passSignatureB64: "",
              submitted: true,
            })
          )
          window.dispatchEvent(new Event(LOCAL_PASS_EVENT))
        }
        setErrorMsg(res.error)
        setSubmitting(false)
        return
      }

      window.localStorage.setItem(
        getBallotStorageKey(boxId),
        JSON.stringify({
          ...storedPass,
          ballotNonceHex: "",
          passSignatureB64: "",
          ranking: undefined,
          submitted: true,
        })
      )
      window.dispatchEvent(new Event(LOCAL_PASS_EVENT))
      setReceiptId(res.receiptId)
    } catch {
      setErrorMsg(t("encryptOrNetworkError"))
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-5">
      <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        {t("seatsNoticePrefix")}{" "}
        <span className="font-medium text-foreground">
          {seats} {t("seatsUnit")}
        </span>{" "}
        {t("seatsNoticeSuffix")}
      </p>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">
            {t("yourRanking")} ({ranking.length}/{candidates.length})
          </h3>
          {ranking.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => setRanking([])}
            >
              {t("clearChoice")}
            </Button>
          )}
        </div>

        {ranking.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            {t("emptyRankingHint")}
          </p>
        ) : (
          <ol className="space-y-2">
            {ranking.map((candidate, idx) => (
              <li
                key={candidate}
                className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <Badge variant="default">#{idx + 1}</Badge>
                  <span className="font-medium">{candidate}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={submitting || idx === 0}
                    onClick={() => moveUp(idx)}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={submitting || idx === ranking.length - 1}
                    onClick={() => moveDown(idx)}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={submitting}
                    onClick={() => removePreference(candidate)}
                  >
                    {t("remove")}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {unranked.length > 0 && (
        <>
          <Separator />
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("availableCandidates")}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {unranked.map((candidate) => (
                <Button
                  key={candidate}
                  type="button"
                  variant="outline"
                  className="justify-between"
                  disabled={submitting}
                  onClick={() => addPreference(candidate)}
                >
                  <span>{candidate}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("addAsRank")}
                    {ranking.length + 1}
                  </span>
                </Button>
              ))}
            </div>
          </div>
        </>
      )}

      {errorMsg && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </p>
      )}

      <Separator />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{t("irreversibleNote")}</p>
        <Button
          type="button"
          disabled={submitting || ranking.length === 0}
          onClick={handleCastBallot}
        >
          {submitting ? t("encryptingBtn") : t("castBtn")}
        </Button>
      </div>
    </div>
  )
}
