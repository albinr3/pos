// Chromium real y componentes de producción. La respuesta de guardado es local y simulada.
import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { runBrowserSuite } from "./run-browser-suite.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const entry = String.raw`
import { createRoot } from "react-dom/client"
import { flushSync } from "react-dom"
import { OperatingCurrencySettings } from "@/app/(app)/settings/operating-currency-settings"
import { OperatingCurrencyProvider, useOperatingMoney } from "@/components/app/operating-currency-provider"
import { saveProductsCache, getProductsCache } from "@/lib/indexed-db"
import { defaultOperatingCurrency } from "@/lib/operating-currency"

const root = createRoot(document.getElementById("app"))
const results = []
const requests = []
const expected = {
  AR: ["ARS"], BO: ["BOB"], BR: ["BRL"], CL: ["CLP"], CO: ["COP"], CR: ["CRC"],
  CU: ["CUP"], DO: ["DOP"], EC: ["USD"], GT: ["GTQ"], HN: ["HNL"], HT: ["HTG"],
  MX: ["MXN"], NI: ["NIO"], PA: ["PAB", "USD"], PE: ["PEN"], PY: ["PYG"],
  SV: ["USD"], US: ["USD"], UY: ["UYU"], VE: ["VES"],
}
const assert = (ok, reason) => { if (!ok) throw new Error(reason) }
const test = async (name, run) => {
  try { await run(); results.push({ name, ok: true }) }
  catch (error) { results.push({ name, ok: false, error: error.message }) }
}
const tick = () => new Promise(resolve => setTimeout(resolve, 10))
const select = () => document.getElementById("operating-currency")
const button = () => [...document.querySelectorAll("button")].find(el => el.textContent.trim() === "Guardar moneda")
const currency = (country, code, revision = 1) => ({ country, code, revision, minorUnits: ["CLP", "PYG"].includes(code) ? 0 : 2, locked: false })

window.fetch = async (url, request) => {
  assert(url === "/api/company-settings/operating-currency" && request.method === "PUT", "Ruta de guardado inesperada")
  const command = JSON.parse(request.body)
  requests.push(command)
  return Response.json({ operatingCurrency: currency(command.country, command.code), canChange: true })
}

function MoneyProbe() {
  const money = useOperatingMoney()
  return <output data-parse={money.parse("125.50")} data-input={money.input(125)} data-step={money.step}>{money.format(125)}</output>
}

await test("El desplegable ofrece las 22 opciones de los 21 países", () => {
  flushSync(() => root.render(<OperatingCurrencySettings initial={{ ...defaultOperatingCurrency, locked: false }} isOwner />))
  const values = [...select().options].map(option => option.value)
  const catalog = Object.entries(expected).flatMap(([country, codes]) => codes.map(code => country + ":" + code))
  assert(values.length === catalog.length && values.every(value => catalog.includes(value)), "El catálogo cambió o contiene duplicados")
  assert(new Set(values).size === catalog.length && select().value === "DO:DOP", "La selección DOP existente debe conservarse")
})

await test("Cada opción de país y moneda envía la revisión original", async () => {
  for (const [country, codes] of Object.entries(expected)) for (const code of codes) {
    const value = country + ":" + code
    const initial = value === "DO:DOP" ? currency("US", "USD", 0) : { ...defaultOperatingCurrency, locked: false }
    flushSync(() => root.render(<OperatingCurrencySettings key={value} initial={initial} isOwner />))
    flushSync(() => {
      select().value = value
      select().dispatchEvent(new Event("change", { bubbles: true }))
    })
    assert(button() && !button().disabled, "El botón no se habilitó para " + value)
    button().click()
    await tick()
    const body = requests.at(-1)
    assert(body?.country === country && body?.code === code && body?.expectedRevision === 0, "Guardado incorrecto para " + value)
  }
  assert(requests.length === 22, "Se duplicaron solicitudes")
})

await test("Las cuentas fijadas y los empleados ven el selector en solo lectura", () => {
  flushSync(() => root.render(<OperatingCurrencySettings key="locked" initial={{ ...currency("CL", "CLP"), locked: true }} isOwner />))
  assert(select().disabled && !button(), "El dueño pudo modificar una moneda fijada")
  flushSync(() => root.render(<OperatingCurrencySettings key="employee" initial={currency("CO", "COP")} isOwner={false} />))
  assert(select().disabled && !button(), "El empleado pudo cambiar la moneda")
})

await test("Cada moneda respeta su unidad en los campos y en pantalla", () => {
  for (const [country, codes] of Object.entries(expected)) for (const code of codes) {
    const selected = currency(country, code)
    flushSync(() => root.render(<OperatingCurrencyProvider currency={selected}><MoneyProbe /></OperatingCurrencyProvider>))
    const element = document.querySelector("output")
    const whole = selected.minorUnits === 0
    assert(element.dataset.input === (whole ? "125" : "1.25"), "Escala incorrecta para " + country + ":" + code)
    assert(element.dataset.parse === (whole ? "NaN" : "12550") && element.dataset.step === (whole ? "1" : "0.01"), "Captura incorrecta para " + code)
    assert(element.textContent && !element.textContent.includes("NaN"), "Formato incorrecto para " + code)
  }
})

await test("IndexedDB separa los importes precargados por empresa, usuario y revisión", async () => {
  const actor = { accountId: "empresa-a", id: "empleado" }
  await saveProductsCache([{ id: "p", accountId: actor.accountId, priceCents: 12500 }], actor)
  const changed = { ...actor, currencyRevision: 1 }
  assert((await getProductsCache(changed)).length === 0, "Se leyó una precarga de otra versión")
  await saveProductsCache([{ id: "p", accountId: actor.accountId, priceCents: 125 }], changed)
  assert((await getProductsCache(changed))[0]?.priceCents === 125, "No se recuperó la precarga vigente")
  assert((await getProductsCache(actor))[0]?.priceCents === 12500, "Se cambió el importe anterior")
  assert((await getProductsCache({ ...changed, id: "otro" })).length === 0, "Se leyó otra cuenta de empleado")
})

document.getElementById("result").textContent = JSON.stringify(results)
`

const bundle = await build({
  absWorkingDir: root,
  stdin: { contents: entry, resolveDir: root, loader: "tsx" },
  bundle: true, write: false, platform: "browser", format: "esm", jsx: "automatic",
  plugins: [{
    name: "navigation-test",
    setup(builder) {
      builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "navigation", namespace: "stub" }))
      builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const useRouter = () => ({ refresh() {} })" }))
    },
  }],
})
const script = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")
await runBrowserSuite(root, "operating-currency-browser", `<!doctype html><meta charset="utf-8"><div id="app"></div><pre id="result">RUNNING</pre><script type="module">${script}</script>`)
