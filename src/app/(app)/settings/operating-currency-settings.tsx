"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { OperatingCurrencySelect } from "@/components/app/operating-currency-select"
import { Button } from "@/components/ui/button"
import type { OperatingCurrency } from "@/lib/operating-currency"

export function OperatingCurrencySettings({ initial, isOwner }: {
  initial: OperatingCurrency & { locked: boolean }
  isOwner: boolean
}) {
  const router = useRouter()
  const [saved, setSaved] = useState(initial)
  const [selection, setSelection] = useState(initial.country + ":" + initial.code)
  const [status, setStatus] = useState("")
  const [pending, startTransition] = useTransition()
  const editable = isOwner && !saved.locked

  function save() {
    const [country, code] = selection.split(":")
    setStatus("")
    startTransition(async () => {
      try {
        const reply = await fetch("/api/company-settings/operating-currency", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ country, code, expectedRevision: saved.revision }),
        })
        const result = await reply.json()
        if (!reply.ok) {
          setStatus(result.error ?? "No se pudo guardar la moneda.")
          if (reply.status === 409) router.refresh()
          return
        }
        setSaved(result.operatingCurrency)
        setStatus("Moneda guardada.")
        router.refresh()
      } catch {
        setStatus("No se pudo conectar. Vuelve a intentarlo.")
      }
    })
  }

  return (
    <div className="grid gap-3">
      <OperatingCurrencySelect id="operating-currency" value={selection} onChange={setSelection} disabled={!editable || pending} />
      {saved.locked && <p className="text-sm text-muted-foreground">La moneda quedó fijada al guardar precios o movimientos.</p>}
      {editable && (
        <Button type="button" variant="outline" className="w-fit" onClick={save}
          disabled={pending || selection === saved.country + ":" + saved.code}>
          Guardar moneda
        </Button>
      )}
      {status && <p role="status" className="text-sm">{status}</p>}
    </div>
  )
}
