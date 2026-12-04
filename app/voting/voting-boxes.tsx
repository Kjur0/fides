"use client"

import { useState, useSyncExternalStore, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { issueBallotPassAction, type IssuedBallotPass } from "./actions"

export interface OpenBoxSummary {
  id: string
  slug: string
  title: string
  candidatesCount: number
}

export interface StoredLocalBallot extends IssuedBallotPass {
  ranking?: string[]
  submitted?: boolean
}

export function getBallotStorageKey(boxId: string): string {
  return `fides_ballot_pass_${boxId}`
}

const LOCAL_PASS_EVENT = "fides-local-pass-change"

function subscribeLocalPass(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(LOCAL_PASS_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(LOCAL_PASS_EVENT, callback)
  }
}

function readLocalPassRaw(boxId: string): string | null {
  try {
    return window.localStorage.getItem(getBallotStorageKey(boxId))
  } catch {
    return null
  }
}

function BoxRow({
  box,
  eligible,
  alreadyIssued,
  isPending,
  isThisBoxPending,
  onIssueAndEnter,
}: {
  box: OpenBoxSummary
  eligible: boolean
  alreadyIssued: boolean
  isPending: boolean
  isThisBoxPending: boolean
  onIssueAndEnter: (box: OpenBoxSummary) => void
}) {
  const router = useRouter()
  const t = useTranslations("voting")

  const rawStored = useSyncExternalStore(
    subscribeLocalPass,
    () => readLocalPassRaw(box.id),
    () => undefined
  )

  const hydrated = rawStored !== undefined
  let localEntry: StoredLocalBallot | null = null
  if (rawStored) {
    try {
      localEntry = JSON.parse(rawStored) as StoredLocalBallot
    } catch {
      localEntry = null
    }
  }

  const hasUnsubmittedLocalPass = Boolean(
    localEntry && !localEntry.submitted && localEntry.ballotNonceHex
  )

  return (
    <div className="flex flex-col justify-between gap-3 rounded-md border p-3.5 sm:flex-row sm:items-center">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{box.title}</span>
          <Badge variant="secondary">
            {box.candidatesCount} {t("candidatesBadgeSuffix")}
          </Badge>
        </div>

        {!hydrated ? (
          <p className="text-xs text-muted-foreground">
            {t("checkingLocalPass")}
          </p>
        ) : hasUnsubmittedLocalPass ? (
          <p className="text-xs font-medium text-foreground">
            {t("localPassReady")}
          </p>
        ) : alreadyIssued ? (
          <p className="text-xs text-muted-foreground">
            {t("ballotSubmittedOrLost")}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("passNotFetchedYet")}
          </p>
        )}
      </div>

      <div className="shrink-0">
        {!hydrated ? (
          <Button size="sm" disabled>
            {t("loadingBtn")}
          </Button>
        ) : hasUnsubmittedLocalPass ? (
          <Button size="sm" onClick={() => router.push("/vote")}>
            {t("enterBoothBtn")}
          </Button>
        ) : alreadyIssued ? (
          <Button size="sm" variant="outline" disabled>
            {t("passIssuedBtn")}
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={!eligible || isPending}
            onClick={() => onIssueAndEnter(box)}
          >
            {isThisBoxPending ? t("issuingPassBtn") : t("issueAndEnterBtn")}
          </Button>
        )}
      </div>
    </div>
  )
}

export function VotingBoxes({
  eligible,
  openBoxes,
  votedBoxIds,
}: {
  eligible: boolean
  openBoxes: OpenBoxSummary[]
  votedBoxIds: string[]
}) {
  const router = useRouter()
  const t = useTranslations("voting")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pendingBoxId, setPendingBoxId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleIssueAndEnter(box: OpenBoxSummary) {
    if (isPending) return
    setErrorMsg(null)
    setPendingBoxId(box.id)

    startTransition(async () => {
      const res = await issueBallotPassAction(box.id)
      setPendingBoxId(null)

      if (!res.ok) {
        setErrorMsg(res.error)
        return
      }

      const stored: StoredLocalBallot = { ...res.pass, submitted: false }
      window.localStorage.setItem(
        getBallotStorageKey(box.id),
        JSON.stringify(stored)
      )
      window.dispatchEvent(new Event(LOCAL_PASS_EVENT))

      router.push("/vote")
    })
  }

  if (openBoxes.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
        {t("noOpenBoxes")}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium">
        {t("openBoxesHeading")} ({openBoxes.length})
      </h3>

      {errorMsg && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </p>
      )}

      <div className="space-y-3">
        {openBoxes.map((box) => (
          <BoxRow
            key={box.id}
            box={box}
            eligible={eligible}
            alreadyIssued={votedBoxIds.includes(box.id)}
            isPending={isPending}
            isThisBoxPending={pendingBoxId === box.id}
            onIssueAndEnter={handleIssueAndEnter}
          />
        ))}
      </div>
    </div>
  )
}
