import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/db"
import { currencyConflictMessage, defaultOperatingCurrency, formatOperatingAmount, operatingMarket } from "@/lib/operating-currency"
import { formatRD } from "@/lib/money"

const select = {
  operatingCountry: true,
  operatingCurrency: true,
  operatingCurrencyRevision: true,
  operatingCurrencyLockedAt: true,
} as const

type Source = Prisma.AccountGetPayload<{ select: typeof select }>
type CurrencyDb = Pick<Prisma.TransactionClient, "account">

export function operatingCurrencySelectionEnabled() {
  // Mantener una forma de pausar el selector sin revertir la migración ni las monedas guardadas.
  return process.env.OPERATING_CURRENCY_SELECTION !== "false"
}

export function accountOperatingCurrency(row: Source | null) {
  if (!row) return { ...defaultOperatingCurrency, locked: false }
  const market = operatingMarket(row.operatingCountry, row.operatingCurrency)
  if (!market) throw new Error("Configuración de moneda inválida")
  return {
    country: market[0], code: market[2], minorUnits: market[5],
    revision: row.operatingCurrencyRevision, locked: row.operatingCurrencyLockedAt !== null,
  }
}

export async function getAccountOperatingCurrency(accountId: string, db: CurrencyDb = prisma) {
  return accountOperatingCurrency(await db.account.findUnique({ where: { id: accountId }, select }))
}

export async function getOperatingMoneyFormatter(accountId?: string) {
  const currency = accountId ? await getAccountOperatingCurrency(accountId) : defaultOperatingCurrency
  return currency.code === "DOP" ? formatRD : (amount: number) => formatOperatingAmount(amount, currency)
}

export class OperatingCurrencyError extends Error {
  constructor(message: string, public status: 400 | 403 | 409) {
    super(message)
  }
}

export function initialOperatingMarket(country: unknown, code: unknown) {
  if ((country === null || country === undefined) && (code === null || code === undefined)) {
    return operatingMarket("DO", "DOP")!
  }
  const market = operatingMarket(country, code)
  if (!market) throw new OperatingCurrencyError("Selecciona un país y una moneda válidos.", 400)
  if (market[0] !== "DO" && !operatingCurrencySelectionEnabled()) {
    throw new OperatingCurrencyError("La selección de moneda aún no está habilitada.", 403)
  }
  return market
}

export async function changeAccountOperatingCurrency(
  actor: { accountId: string; id: string; isOwner: boolean },
  input: { country: unknown; code: unknown; expectedRevision: unknown },
) {
  if (!actor.isOwner || !operatingCurrencySelectionEnabled()) {
    throw new OperatingCurrencyError("El cambio de moneda no está disponible.", 403)
  }
  const market = initialOperatingMarket(input.country, input.code)
  if (typeof input.expectedRevision !== "number" || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) {
    throw new OperatingCurrencyError("La revisión de moneda es inválida.", 400)
  }
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Account" WHERE id = ${actor.accountId} AND "deletionRequestedAt" IS NULL FOR NO KEY UPDATE
    `
    if (!rows.length) throw new OperatingCurrencyError("La cuenta no está disponible.", 403)
    const current = await getAccountOperatingCurrency(actor.accountId, tx)
    if (current.country === market[0] && current.code === market[2]) return current
    if (current.revision !== input.expectedRevision) throw new OperatingCurrencyError(currencyConflictMessage, 409)
    if (current.locked) {
      throw new OperatingCurrencyError("La moneda quedó fijada al guardar precios o movimientos en esta cuenta.", 409)
    }
    const row = await tx.account.update({
      where: { id: actor.accountId },
      data: {
        operatingCountry: market[0], operatingCurrency: market[2],
        operatingCurrencyRevision: { increment: 1 },
      },
      select,
    })
    const accountId = actor.accountId
    const taxRate = market[0] === "DO" ? 1800 : 0
    await tx.treasuryAccount.updateMany({ where: { accountId }, data: { currency: market[2] } })
    await tx.companySettings.updateMany({
      where: { accountId },
      data: { itbisRateBp: taxRate, ...(market[0] !== "DO" && { legalTipEnabled: false, showItbisOnReceipts: false }) },
    })
    // Solo los productos sembrados y sin uso pueden cambiar de escala al inicializar el negocio.
    await tx.$queryRaw`SELECT set_config('movopos.initializing_currency', ${accountId}, true)`
    const demos = await tx.product.findMany({
      where: { accountId, isOnboardingDemo: true },
      select: { id: true, priceCents: true, costCents: true },
    })
    const factor = 10 ** (market[5] - current.minorUnits)
    for (const product of demos) {
      await tx.product.update({
        where: { id: product.id },
        data: {
          priceCents: Math.round(product.priceCents * factor), costCents: Math.round(product.costCents * factor),
          itbisRateBp: taxRate,
        },
      })
    }
    await tx.auditLog.create({
      data: {
        accountId, userId: actor.id, action: "SETTINGS_CHANGED", resourceType: "OperatingCurrency",
        oldValue: { country: current.country, code: current.code, revision: current.revision },
        newValue: { country: market[0], code: market[2], revision: row.operatingCurrencyRevision },
      },
    })
    return accountOperatingCurrency(row)
  })
}
