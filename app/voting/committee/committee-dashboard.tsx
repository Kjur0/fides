"use client"

import { useEffect, useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import type { BoxDoc, CommitteeDoc } from "@/lib/db/cosmos"
import type { VoterSession } from "@/lib/auth/msal"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import {
  inspectArmoredPublicKey,
  type InspectedPgpKey,
} from "@/lib/crypto/inspect-pgp"
import {
  computeBoxTallyAction,
  createBoxAction,
  createInviteCodeAction,
  publishTalliedResultAction,
  saveCommitteeKeyAction,
  signAndTransitionBoxAction,
  type ComputedTallyPreview,
} from "./actions"
import { ProtocolSignBox } from "./protocol-sign-box"

type BoxWithPayload = BoxDoc & { nextReceiptPayload: string | null }

export function CommitteeDashboard({
  session,
  committee,
  isLead,
  boxes,
}: {
  session: VoterSession
  committee: CommitteeDoc
  isLead: boolean
  boxes: BoxWithPayload[]
}) {
  const t = useTranslations("committee")
  const [pkArmored, setPkArmored] = useState(committee.publicKeyArmored)
  const [algPolicy, setAlgPolicy] = useState(
    committee.declaredAlgorithmPolicy ?? ""
  )
  const [inspectedKey, setInspectedKey] = useState<InspectedPgpKey | null>(null)
  const [copiedPk, setCopiedPk] = useState(false)
  const [inviteCode, setInviteCode] = useState<string | null>(null)

  const [boxTitle, setBoxTitle] = useState("")
  const [boxSlug, setBoxSlug] = useState("")
  const [boxSeats, setBoxSeats] = useState(1)
  const [boxCandidates, setBoxCandidates] = useState("")

  const [signatures, setSignatures] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const [tallyPreviews, setTallyPreviews] = useState<
    Record<string, ComputedTallyPreview>
  >({})
  const [resultSigs, setResultSigs] = useState<Record<string, string>>({})

  useEffect(() => {
    let active = true
    inspectArmoredPublicKey(committee.publicKeyArmored).then((info) => {
      if (active) setInspectedKey(info)
    })
    return () => {
      active = false
    }
  }, [committee.publicKeyArmored])

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between">
          <div>
            <CardTitle>{t("dashboardTitle")}</CardTitle>
            <CardDescription>
              {session.name} ({session.email})
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={isLead ? "default" : "secondary"}>
              {isLead ? t("roleLead") : t("roleMember")}
            </Badge>
            <Badge
              variant={committee.publicKeyActive ? "outline" : "destructive"}
            >
              {committee.publicKeyActive
                ? t("pkActiveBadge")
                : t("pkInactiveBadge")}
            </Badge>
          </div>
        </CardHeader>

        <CardContent>
          <div className="space-y-3 text-sm">
            <p className="font-medium">
              {t("membersHeading")} ({committee.members.length}):
            </p>
            <div className="flex flex-wrap gap-2">
              {committee.members.map((m) => (
                <Badge key={m.memberId} variant="outline">
                  {m.label} ({m.role})
                </Badge>
              ))}
            </div>

            {isLead && (
              <div className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => {
                    setError(null)
                    startTransition(async () => {
                      const res = await createInviteCodeAction()
                      if (res.ok) setInviteCode(res.code)
                      else setError(res.error)
                    })
                  }}
                >
                  {t("generateInviteBtn")}
                </Button>
                {inviteCode && (
                  <p className="mt-2 rounded-md bg-muted p-2 font-mono text-xs">
                    {t("inviteCodeLabel")}{" "}
                    <span className="font-bold select-all">{inviteCode}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {feedback && (
        <p className="rounded-md border bg-muted px-3 py-2 text-xs">
          {feedback}
        </p>
      )}
      {error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </p>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between">
          <div>
            <CardTitle>{t("gpgCardTitle")}</CardTitle>
            <CardDescription>
              {committee.declaredAlgorithmPolicy
                ? `${t("declaredAlgPrefix")} ${committee.declaredAlgorithmPolicy}`
                : t("gpgCardDesc")}
            </CardDescription>
          </div>
          {committee.publicKeyActive && committee.publicKeyArmored && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(committee.publicKeyArmored)
                setCopiedPk(true)
                window.setTimeout(() => setCopiedPk(false), 2000)
              }}
            >
              {copiedPk ? t("copiedPkBtn") : t("copyPkBtn")}
            </Button>
          )}
        </CardHeader>

        <CardContent>
          <div className="space-y-4 text-xs">
            {committee.publicKeyActive && inspectedKey ? (
              <div className="space-y-3 rounded-md border bg-muted/40 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <p className="text-muted-foreground">
                      {t("fingerprintLabel")}
                    </p>
                    <p className="font-mono font-semibold break-all">
                      {inspectedKey.primaryFingerprint}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">
                      {t("algAndDateLabel")}
                    </p>
                    <p className="font-mono">
                      {inspectedKey.algorithm} · {inspectedKey.createdAt}
                    </p>
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-muted-foreground">{t("uidsLabel")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedKey.userIds.map((uid) => (
                      <Badge key={uid} variant="secondary">
                        {uid}
                      </Badge>
                    ))}
                  </div>
                </div>

                {inspectedKey.subkeys.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-muted-foreground">
                      {t("subkeysLabel")} ({inspectedKey.subkeys.length}):
                    </p>
                    <div className="space-y-1">
                      {inspectedKey.subkeys.map((sk) => (
                        <div
                          key={sk.fingerprint}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border bg-background px-2.5 py-1.5 font-mono"
                        >
                          <span>{sk.keyId}</span>
                          <span>{sk.algorithm}</span>
                          <span className="text-muted-foreground">
                            {sk.fingerprint.slice(0, 16)}...
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <details className="pt-1">
                  <summary className="cursor-pointer font-medium">
                    {t("showRawPkSummary")}
                  </summary>
                  <pre className="mt-2 overflow-x-auto rounded-md border bg-background p-2.5 font-mono text-xs select-all">
                    {committee.publicKeyArmored}
                  </pre>
                </details>
              </div>
            ) : (
              <p className="rounded-md border border-dashed p-3 text-muted-foreground">
                {t("noPkConfigured")}
              </p>
            )}

            {isLead && (
              <>
                <Separator />
                <div className="space-y-3 pt-1">
                  <p className="font-medium">
                    {committee.publicKeyActive
                      ? t("updatePkHeading")
                      : t("configurePkHeading")}
                  </p>
                  <Input
                    placeholder={t("algPolicyPlaceholder")}
                    value={algPolicy}
                    onChange={(e) => setAlgPolicy(e.target.value)}
                    disabled={isPending}
                  />
                  <Textarea
                    rows={5}
                    placeholder="-----BEGIN PGP PUBLIC KEY BLOCK-----"
                    value={pkArmored}
                    onChange={(e) => setPkArmored(e.target.value)}
                    disabled={isPending}
                  />
                  <Button
                    type="button"
                    disabled={isPending || !pkArmored.trim()}
                    onClick={() => {
                      setError(null)
                      setFeedback(null)
                      startTransition(async () => {
                        const res = await saveCommitteeKeyAction(
                          pkArmored,
                          algPolicy
                        )
                        if (res.ok) {
                          setFeedback(
                            t("userIdsFeedback", {
                              userIds: res.userIds.join(", "),
                            })
                          )
                        } else {
                          setError(res.error)
                        }
                      })
                    }}
                  >
                    {t("savePkBtn")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {isLead && (
        <Card>
          <CardHeader>
            <CardTitle>{t("newBoxTitle")}</CardTitle>
            <CardDescription>{t("newBoxDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  placeholder={t("boxTitlePlaceholder")}
                  value={boxTitle}
                  onChange={(e) => setBoxTitle(e.target.value)}
                  disabled={isPending}
                />
                <Input
                  placeholder={t("boxSlugPlaceholder")}
                  value={boxSlug}
                  onChange={(e) => setBoxSlug(e.target.value)}
                  disabled={isPending}
                />
                <Input
                  type="number"
                  min={1}
                  max={20}
                  placeholder={t("boxSeatsPlaceholder")}
                  value={boxSeats}
                  onChange={(e) =>
                    setBoxSeats(Math.max(1, Number(e.target.value) || 1))
                  }
                  disabled={isPending}
                />
              </div>
              <Textarea
                rows={4}
                placeholder={t("boxCandidatesPlaceholder")}
                value={boxCandidates}
                onChange={(e) => setBoxCandidates(e.target.value)}
                disabled={isPending}
              />
              <Button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setError(null)
                  setFeedback(null)
                  startTransition(async () => {
                    const res = await createBoxAction(
                      boxTitle,
                      boxSlug,
                      boxSeats,
                      boxCandidates
                    )
                    if (res.ok) {
                      setBoxTitle("")
                      setBoxSlug("")
                      setBoxSeats(1)
                      setBoxCandidates("")
                      setFeedback(res.boxId)
                    } else {
                      setError(res.error)
                    }
                  })
                }}
              >
                {t("createBoxBtn")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-4">
        <h2 className="text-lg font-semibold">
          {t("boxesHeading")} ({boxes.length})
        </h2>
        {boxes.map((box) => {
          const targetState =
            box.status === "draft"
              ? "SEALED"
              : box.status === "open"
                ? "CLOSED"
                : null

          const translatedStatus = t(`status_${box.status}`)
          const translatedTargetState = targetState
            ? t(`targetState_${targetState}`)
            : null

          return (
            <Card key={box.id}>
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <CardTitle>{box.title}</CardTitle>
                  <CardDescription>
                    /vote/{box.slug} · {t("seatsCountLabel")}: {box.seats ?? 1}{" "}
                    · {t("issuedCountLabel")}: {box.ballotsIssued}
                  </CardDescription>
                </div>
                <Badge>{translatedStatus}</Badge>
              </CardHeader>

              <CardContent>
                <div className="space-y-3 text-xs">
                  <p>
                    <span className="font-medium">{t("candidatesPrefix")}</span>{" "}
                    {box.candidates.join(", ")}
                  </p>

                  {box.sealReceipt && (
                    <p className="font-mono text-muted-foreground">
                      {t("sealReceiptLabel")}:{" "}
                      {box.sealReceipt.digestHex.slice(0, 16)}... (
                      {box.sealReceipt.signedAt})
                    </p>
                  )}
                  {box.closeReceipt && (
                    <p className="font-mono text-muted-foreground">
                      {t("closeReceiptLabel")}:{" "}
                      {box.closeReceipt.digestHex.slice(0, 16)}... (
                      {box.closeReceipt.signedAt})
                    </p>
                  )}

                  {targetState &&
                    translatedTargetState &&
                    box.nextReceiptPayload && (
                      <>
                        <Separator />
                        <ProtocolSignBox
                          title={`${t("signTransitionTitlePrefix")} ${translatedTargetState}`}
                          payload={box.nextReceiptPayload}
                          signatureValue={signatures[box.id] ?? ""}
                          onSignatureChangeAction={(val) =>
                            setSignatures((prev) => ({
                              ...prev,
                              [box.id]: val,
                            }))
                          }
                          submitLabel={`${t("confirmGpgBtnPrefix")} (${translatedTargetState})`}
                          submitVariant={
                            targetState === "CLOSED" ? "destructive" : "default"
                          }
                          disabled={isPending}
                          onSubmitAction={() => {
                            setError(null)
                            setFeedback(null)
                            startTransition(async () => {
                              const res = await signAndTransitionBoxAction(
                                box.id,
                                targetState,
                                signatures[box.id] ?? ""
                              )
                              if (res.ok) {
                                setFeedback(
                                  `${box.title} -> ${translatedTargetState}`
                                )
                              } else {
                                setError(res.error)
                              }
                            })
                          }}
                        />
                      </>
                    )}

                  {isLead && box.status === "closed" && (
                    <>
                      <Separator />
                      <div className="space-y-3 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium">
                            {t("tallySectionTitle")} ({box.seats ?? 1})
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={isPending}
                            onClick={() => {
                              setError(null)
                              setFeedback(null)
                              startTransition(async () => {
                                const res = await computeBoxTallyAction(box.id)
                                if (res.ok) {
                                  setTallyPreviews((prev) => ({
                                    ...prev,
                                    [box.id]: res.preview,
                                  }))
                                } else {
                                  setError(res.error)
                                }
                              })
                            }}
                          >
                            {t("decryptAndTallyBtn")}
                          </Button>
                        </div>

                        {tallyPreviews[box.id] && (
                          <div className="space-y-3">
                            <div className="space-y-2 rounded-md border bg-muted/40 p-3">
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                <div>
                                  <p className="text-muted-foreground">
                                    {t("statIssued")}
                                  </p>
                                  <p className="font-semibold">
                                    {tallyPreviews[box.id].ballotsIssued}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">
                                    {t("statSubmitted")}
                                  </p>
                                  <p className="font-semibold">
                                    {tallyPreviews[box.id].ballotsSubmitted}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">
                                    {t("statValid")}
                                  </p>
                                  <p className="font-semibold">
                                    {tallyPreviews[box.id].validBallots}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">
                                    {t("statInvalid")}
                                  </p>
                                  <p className="font-semibold">
                                    {tallyPreviews[box.id].invalidBallots}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">
                                    {t("statLost")}
                                  </p>
                                  <p className="font-semibold">
                                    {tallyPreviews[box.id].ballotsLost}
                                  </p>
                                </div>
                              </div>

                              <p>
                                <span className="font-medium">
                                  {t("electedLabel")} (
                                  {
                                    tallyPreviews[box.id].electedCandidates
                                      .length
                                  }
                                  /{tallyPreviews[box.id].seats},{" "}
                                  {t("droopQuotaLabel")}:{" "}
                                  {tallyPreviews[box.id].stvOutcome.quota}):
                                </span>{" "}
                                {tallyPreviews[box.id].electedCandidates.join(
                                  ", "
                                ) || t("noWinners")}
                              </p>
                            </div>

                            <ProtocolSignBox
                              title={t("finalProtocolTitle")}
                              payload={
                                tallyPreviews[box.id].signableProtocolPayload
                              }
                              signatureValue={resultSigs[box.id] ?? ""}
                              onSignatureChangeAction={(val) =>
                                setResultSigs((prev) => ({
                                  ...prev,
                                  [box.id]: val,
                                }))
                              }
                              submitLabel={t("publishAndPurgeBtn")}
                              disabled={isPending}
                              onSubmitAction={() => {
                                setError(null)
                                setFeedback(null)
                                startTransition(async () => {
                                  const res = await publishTalliedResultAction({
                                    boxId: box.id,
                                    detachedSignatureArmored:
                                      resultSigs[box.id] ?? "",
                                  })
                                  if (res.ok) {
                                    setFeedback(
                                      `${box.title} -> ${t("status_tallied")}`
                                    )
                                  } else {
                                    setError(res.error)
                                  }
                                })
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
