import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

// Cargar con el mismo gancho de tsx que usa el resto del proyecto CommonJS.
const require = createRequire(import.meta.url)
const {
  defaultOperatingCurrency,
  formatOperatingAmount,
  matchesOperatingCurrency,
  operatingMarket,
  operatingMarkets,
  parseOperatingAmount,
  readOperatingCurrencyHeader,
} = require("../src/lib/operating-currency.ts") as typeof import("../src/lib/operating-currency")

test("el catálogo distingue países con USD y las dos opciones panameñas", () => {
  assert.equal(new Set(operatingMarkets.map(([country]) => country)).size, 21)
  for (const country of ["EC", "SV", "PA", "US"]) assert.ok(operatingMarket(country, "USD"))
  assert.ok(operatingMarket("PA", "PAB"))
  assert.equal(operatingMarket("DO", "MXN"), undefined)
})

test("respeta la precisión de USD, COP, CLP y PYG", () => {
  for (const [country, code, minorUnits] of [
    ["US", "USD", 2], ["CO", "COP", 2], ["CL", "CLP", 0], ["PY", "PYG", 0],
  ] as const) {
    const currency = { country, code, minorUnits, revision: 1 }
    assert.equal(parseOperatingAmount("20000000", currency), 20_000_000 * 10 ** minorUnits)
    assert.equal(parseOperatingAmount("2.15", currency), minorUnits ? 215 : NaN)
    assert.match(formatOperatingAmount(100, currency, true), new RegExp(code))
  }
  assert.equal(parseOperatingAmount("21474836.47"), 2_147_483_647)
  assert.ok(Number.isNaN(parseOperatingAmount("21474836.48")))
})

test("la cola conserva la versión original y DOP anterior solo acepta revisión cero", () => {
  const current = { code: "CLP", revision: 2 }
  assert.equal(matchesOperatingCurrency(defaultOperatingCurrency, null), true)
  assert.equal(matchesOperatingCurrency(current, null), false)
  assert.equal(matchesOperatingCurrency(current, { code: "CLP", revision: 1 }), false)
  assert.equal(matchesOperatingCurrency(current, readOperatingCurrencyHeader(new Headers({ "X-Operating-Currency": "CLP:2" }))), true)
  assert.equal(matchesOperatingCurrency(current, readOperatingCurrencyHeader(new Headers({ "X-Operating-Currency": "CLP:2:1" }))), false)
})
