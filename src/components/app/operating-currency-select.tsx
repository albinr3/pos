"use client"

import { Label } from "@/components/ui/label"
import { operatingMarkets } from "@/lib/operating-currency"

export function OperatingCurrencySelect({ id, disabled, value, onChange }: {
  id: string
  disabled: boolean
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>País y moneda</Label>
      <select id={id} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}
        className="w-full rounded-md border bg-background px-3 py-2 text-sm">
        {operatingMarkets.map(([country, countryName, code, currencyName]) => (
          <option value={country + ":" + code} key={country + ":" + code}>
            {countryName} · {currencyName} ({code})
          </option>
        ))}
      </select>
    </div>
  )
}
