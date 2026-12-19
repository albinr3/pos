"use client"

import { useEffect, useState, useRef } from "react"
import { Input } from "@/components/ui/input"
import { useOperatingMoney } from "@/components/app/operating-currency-provider"

export function PriceInput({
  id,
  valueCents,
  onChangeCents,
  disabled,
  maxCents,
  className,
}: {
  id?: string
  valueCents: number
  onChangeCents: (cents: number) => void
  disabled?: boolean
  maxCents?: number
  className?: string
}) {
  const { parse: toMinor, input: formatInput, currency } = useOperatingMoney()
  const [inputValue, setInputValue] = useState<string>("")
  const isUserTypingRef = useRef(false)

  // Sincronizar el valor del input cuando valueCents cambia externamente (solo si no está escribiendo)
  useEffect(() => {
    if (!isUserTypingRef.current) {
      const formatted = formatInput(valueCents)
      setInputValue(formatted)
    }
  }, [valueCents, formatInput])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let newValue = e.target.value

    // Solo permitir números y un punto decimal
    // Permitir valores vacíos para poder borrar
    if (newValue === "") {
      setInputValue("")
      onChangeCents(0)
      return
    }

    // Remover todo excepto números y un punto decimal
    // Permitir solo un punto decimal
    const cleaned = newValue.replace(/[^0-9.]/g, "")
    const parts = cleaned.split(".")

    // Si hay más de un punto, mantener solo el primero
    if (parts.length > 2) {
      newValue = parts[0] + "." + parts.slice(1).join("")
    } else {
      newValue = cleaned
    }

    if (currency.minorUnits === 0) newValue = parts[0]
    else if (parts.length === 2 && parts[1].length > currency.minorUnits) {
      newValue = parts[0] + "." + parts[1].substring(0, currency.minorUnits)
    }

    isUserTypingRef.current = true
    setInputValue(newValue)

    const cents = toMinor(newValue)
    if (!Number.isSafeInteger(cents)) return
    // Si hay un máximo, limitar el valor
    const finalCents = maxCents !== undefined ? Math.min(cents, maxCents) : cents
    onChangeCents(finalCents)

    // Si se limitó el valor, actualizar el input mostrado
    if (maxCents !== undefined && cents > maxCents) {
      const limitedValue = formatInput(finalCents)
      setInputValue(limitedValue)
    }
  }

  const handleBlur = () => {
    // Al perder el foco, formatear el valor correctamente
    isUserTypingRef.current = false
    const cents = toMinor(inputValue)
    if (!Number.isSafeInteger(cents)) {
      setInputValue(formatInput(valueCents))
      return
    }
    const finalCents = maxCents !== undefined ? Math.min(cents, maxCents) : cents
    const formatted = formatInput(finalCents)
    setInputValue(formatted)
    // Asegurar que el valor final sea el correcto
    onChangeCents(finalCents)
  }

  return (
    <Input
      id={id}
      value={inputValue}
      onChange={handleChange}
      onBlur={handleBlur}
      inputMode={currency.minorUnits ? "decimal" : "numeric"}
      disabled={disabled}
      type="text"
      className={className}
    />
  )
}
