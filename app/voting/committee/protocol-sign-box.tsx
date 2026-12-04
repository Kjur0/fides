"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

export function ProtocolSignBox({
  title,
  payload,
  signatureValue,
  onSignatureChangeAction,
  submitLabel,
  submitVariant = "default",
  disabled,
  onSubmitAction,
}: {
  title: string
  payload: string
  signatureValue: string
  onSignatureChangeAction: (value: string) => void
  submitLabel: string
  submitVariant?: "default" | "destructive"
  disabled: boolean
  onSubmitAction: () => void
}) {
  const t = useTranslations("committee")
  const tCommon = useTranslations("common")
  const [copiedType, setCopiedType] = useState<"payload" | "cmd" | null>(null)
  const [platform, setPlatform] = useState<"unix" | "windows">("unix")

  const fileSignCommand = "gpg --armor --detach-sign --output - protocol.txt"
  const windowsClipboardCommand = `$t = (Get-Clipboard -Raw) -replace "\`r\`n", "\`n"; [IO.File]::WriteAllBytes("$env:TEMP\\fides-protocol.txt", [Text.Encoding]::UTF8.GetBytes($t)); gpg --armor --detach-sign --output - "$env:TEMP\\fides-protocol.txt"`
  const unixHereDocCommand = `cat << 'EOF' | gpg --armor --detach-sign\n${payload}\nEOF`

  const activeCommand =
    platform === "windows" ? windowsClipboardCommand : unixHereDocCommand

  async function copyText(text: string, type: "payload" | "cmd") {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedType(type)
      window.setTimeout(() => setCopiedType(null), 2000)
    } catch {
      // Ignore if clipboard access is blocked
    }
  }

  function downloadProtocolFile() {
    const bytes = new TextEncoder().encode(payload)
    const blob = new Blob([bytes], { type: "text/plain;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "protocol.txt"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-foreground">{title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={downloadProtocolFile}
          >
            {t("downloadProtocolBtn")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => copyText(payload, "payload")}
          >
            {copiedType === "payload" ? tCommon("copied") : t("copyPayloadBtn")}
          </Button>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-muted-foreground">{t("step1Payload")}</p>
        <pre className="overflow-x-auto rounded-md border bg-background p-2.5 font-mono text-xs select-all">
          {payload}
        </pre>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">{t("step2FileCmd")}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => copyText(fileSignCommand, "cmd")}
          >
            {copiedType === "cmd" ? tCommon("copied") : tCommon("copy")}
          </Button>
        </div>
        <pre className="overflow-x-auto rounded-md border bg-background p-2.5 font-mono text-xs select-all">
          {fileSignCommand}
        </pre>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-muted-foreground">{t("optionBPipe")}</p>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={platform === "unix" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setPlatform("unix")}
            >
              Linux / macOS
            </Button>
            <Button
              type="button"
              variant={platform === "windows" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setPlatform("windows")}
            >
              Windows (PowerShell)
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => copyText(activeCommand, "cmd")}
            >
              {tCommon("copy")}
            </Button>
          </div>
        </div>
        {platform === "windows" && (
          <p className="text-muted-foreground">{t("psClipboardHint")}</p>
        )}
        <pre className="overflow-x-auto rounded-md border bg-background p-2.5 font-mono text-xs select-all">
          {activeCommand}
        </pre>
      </div>

      <div className="space-y-1.5">
        <p className="text-muted-foreground">{t("step3PasteSig")}</p>
        <Textarea
          rows={5}
          placeholder={
            "-----BEGIN PGP SIGNATURE-----\n\n...\n-----END PGP SIGNATURE-----"
          }
          value={signatureValue}
          onChange={(e) => onSignatureChangeAction(e.target.value)}
          disabled={disabled}
        />
      </div>

      <Button
        type="button"
        size="sm"
        variant={submitVariant}
        disabled={disabled || !signatureValue.trim()}
        onClick={onSubmitAction}
      >
        {submitLabel}
      </Button>
    </div>
  )
}
