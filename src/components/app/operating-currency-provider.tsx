"use client"

import { createContext, useContext, useMemo } from "react"
import { formatRD, toCents } from "@/lib/money"
import {
  defaultOperatingCurrency,
  formatOperatingAmount,
  operatingAmountToMajor,
  parseOperatingAmount,
  type OperatingCurrency,
} from "@/lib/operating-currency"

const CurrencyContext = createContext(defaultOperatingCurrency)

export function OperatingCurrencyProvider({ currency, children }: {
  currency: OperatingCurrency
  children: React.ReactNode
}) {
  return <CurrencyContext.Provider value={currency}>{children}</CurrencyContext.Provider>
}

export function useOperatingCurrency() {
  return useContext(CurrencyContext)
}

export function useOperatingMoney() {
  const currency = useOperatingCurrency()
  const isLegacy = currency.code === "DOP"
  return useMemo(() => ({
    currency,
    format: isLegacy ? formatRD : (value: number) => formatOperatingAmount(value, currency),
    parse: isLegacy ? toCents : (input: string | number) => input === "" ? 0 : parseOperatingAmount(input, currency),
    major: (value: number) => operatingAmountToMajor(value, currency),
    input: (value: number) => operatingAmountToMajor(value, currency).toFixed(currency.minorUnits),
    step: currency.minorUnits === 0 ? "1" : "0.01",
  }), [currency, isLegacy])
}
