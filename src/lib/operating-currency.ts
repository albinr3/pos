export const operatingMarkets = [
  ["AR", "Argentina", "ARS", "Peso argentino", "es-AR", 2],
  ["BO", "Bolivia", "BOB", "Boliviano", "es-BO", 2],
  ["BR", "Brasil", "BRL", "Real brasileño", "pt-BR", 2],
  ["CL", "Chile", "CLP", "Peso chileno", "es-CL", 0],
  ["CO", "Colombia", "COP", "Peso colombiano", "es-CO", 2],
  ["CR", "Costa Rica", "CRC", "Colón costarricense", "es-CR", 2],
  ["CU", "Cuba", "CUP", "Peso cubano", "es-CU", 2],
  ["EC", "Ecuador", "USD", "Dólar estadounidense", "es-EC", 2],
  ["SV", "El Salvador", "USD", "Dólar estadounidense", "es-SV", 2],
  ["US", "Estados Unidos", "USD", "Dólar estadounidense", "en-US", 2],
  ["GT", "Guatemala", "GTQ", "Quetzal", "es-GT", 2],
  ["HT", "Haití", "HTG", "Gourde", "fr-HT", 2],
  ["HN", "Honduras", "HNL", "Lempira", "es-HN", 2],
  ["MX", "México", "MXN", "Peso mexicano", "es-MX", 2],
  ["NI", "Nicaragua", "NIO", "Córdoba", "es-NI", 2],
  ["PA", "Panamá", "PAB", "Balboa", "es-PA", 2],
  ["PA", "Panamá", "USD", "Dólar estadounidense", "es-PA", 2],
  ["PY", "Paraguay", "PYG", "Guaraní", "es-PY", 0],
  ["PE", "Perú", "PEN", "Sol", "es-PE", 2],
  ["DO", "República Dominicana", "DOP", "Peso dominicano", "es-DO", 2],
  ["UY", "Uruguay", "UYU", "Peso uruguayo", "es-UY", 2],
  ["VE", "Venezuela", "VES", "Bolívar", "es-VE", 2],
] as const

export type OperatingMarket = (typeof operatingMarkets)[number]
export type OperatingCurrency = {
  country: string
  code: string
  minorUnits: number
  revision: number
}
export type OperatingCurrencyVersion = Pick<OperatingCurrency, "code" | "revision">

export const currencyConflictMessage =
  "La moneda del negocio cambió. Actualiza la sesión y revisa el movimiento pendiente."

export const defaultOperatingCurrency: OperatingCurrency = {
  country: "DO", code: "DOP", minorUnits: 2, revision: 0,
}

// Las columnas comerciales siguen siendo INTEGER para que las versiones anterior y nueva puedan operar durante el despliegue.
export const MAX_OPERATING_MINOR_AMOUNT = 2_147_483_647

export function operatingMarket(country: unknown, currency: unknown) {
  return operatingMarkets.find(item => item[0] === country && item[2] === currency)
}

export function formatOperatingAmount(amount: number, currency = defaultOperatingCurrency, codeOnly = false) {
  const locale = operatingMarket(currency.country, currency.code)?.[4] ?? "es-DO"
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.code,
    currencyDisplay: codeOnly ? "code" : "symbol",
    minimumFractionDigits: currency.minorUnits,
    maximumFractionDigits: currency.minorUnits,
  }).format(amount / 10 ** currency.minorUnits)
}

export function operatingAmountToMajor(amount: number, currency = defaultOperatingCurrency) {
  return amount / 10 ** currency.minorUnits
}

export function parseOperatingAmount(input: string | number, currency = defaultOperatingCurrency) {
  const value = String(input).trim()
  const [whole, fraction = ""] = value.split(".")
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) || fraction.length > currency.minorUnits) return NaN
  // Concatenar dígitos evita el redondeo binario de Number(value) * 100 en importes grandes.
  const scaled = Number(whole.replace("-", "") + fraction.padEnd(currency.minorUnits, "0"))
  return Number.isSafeInteger(scaled) && scaled <= MAX_OPERATING_MINOR_AMOUNT
    ? (value.startsWith("-") ? -scaled : scaled)
    : NaN
}

export function readOperatingCurrencyHeader(headers: Headers) {
  const value = headers.get("X-Operating-Currency")
  const match = value?.match(/^([A-Z]{3}):(0|[1-9][0-9]{0,9})$/)
  return value === null ? null : { code: match?.[1] ?? "", revision: match ? Number(match[2]) : -1 }
}

export function matchesOperatingCurrency(current: OperatingCurrencyVersion, expected?: OperatingCurrencyVersion | null) {
  // Los clientes anteriores al contrato usaban exclusivamente DOP.
  return expected ? expected.code === current.code && expected.revision === current.revision : current.code === "DOP" && current.revision === 0
}
