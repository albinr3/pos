import { getAccountOperatingCurrency } from "@/lib/account-operating-currency"
import { parseOperatingAmount, readOperatingCurrencyHeader } from "@/lib/operating-currency"
import { MAX_OPERATING_MINOR_AMOUNT } from "@/lib/operating-currency"
import { cashRequest, cashDeviceHashFromRequest } from "@/lib/cash-context"
import { cashErrorResponse } from "@/lib/cash-http"
import { NextRequest, NextResponse } from "next/server"
import { getCurrentUserFromRequest } from "../_helpers/auth"
import { addPayment } from "@/app/(app)/ar/actions"
import { PaymentMethod } from "@prisma/client"
import { prisma } from "@/lib/db"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Error inesperado"
}

function parseSkip(value: string | null): number | null {
  if (value === null) return null
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return parsed
}

function parseTake(value: string | null, defaultValue: number, max: number): number {
  if (value === null) return defaultValue
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed)) return defaultValue
  return Math.min(max, Math.max(1, parsed))
}

// GET /api/payments - Listar recibos de pago
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request)
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }

    const searchParams = request.nextUrl.searchParams
    const query = (searchParams.get("query") || "").trim()
    const normalizedVisualQuery = query ? query.replace(/^#/, "") : ""
    const visualIdQuery = normalizedVisualQuery && /^\d+$/.test(normalizedVisualQuery) ? Number(normalizedVisualQuery) : null
    const requestedSkip = parseSkip(searchParams.get("skip"))
    const take = parseTake(searchParams.get("take"), 200, 500)
    const effectiveSkip = requestedSkip ?? 0

    const payments = await prisma.payment.findMany({
      where: {
        ar: {
          sale: {
            accountId: user.accountId,
          },
        },
        ...(query
          ? {
              OR: [
                { receiptCode: { contains: query, mode: "insensitive" } },
                { note: { contains: query, mode: "insensitive" } },
                { transferBankName: { contains: query, mode: "insensitive" } },
                { ar: { customer: { name: { contains: query, mode: "insensitive" } } } },
                ...(visualIdQuery !== null ? [{ ar: { customer: { visualId: visualIdQuery } } }] : []),
                { ar: { sale: { invoiceCode: { contains: query, mode: "insensitive" } } } },
              ],
            }
          : {}),
      },
      orderBy: { paidAt: "desc" },
      include: {
        ar: {
          include: {
            customer: { select: { id: true, visualId: true, name: true, phone: true } },
            sale: { select: { id: true, invoiceCode: true, cancelledAt: true } },
          },
        },
        user: { select: { id: true, username: true, name: true } },
        cancelledUser: { select: { id: true, username: true, name: true } },
      },
      skip: effectiveSkip,
      take: take + 1,
    })

    const hasMore = payments.length > take
    const pageItems = hasMore ? payments.slice(0, take) : payments
    const nextSkip = hasMore ? effectiveSkip + take : null

    return NextResponse.json({
      data: pageItems.map((p) => ({
        id: p.id,
        arId: p.arId,
        receiptNumber: p.receiptNumber,
        receiptCode: p.receiptCode,
        amountCents: p.amountCents,
        method: p.method,
        treasuryAccountId: p.treasuryAccountId ?? null,
        transferBankName: p.transferBankName,
        note: p.note,
        paidAt: p.paidAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
        cancelledAt: p.cancelledAt ? p.cancelledAt.toISOString() : null,
        cancelledBy: p.cancelledBy || null,
        customer: p.ar?.customer
          ? {
              id: p.ar.customer.id,
              visualId: p.ar.customer.visualId,
              name: p.ar.customer.name,
              phone: p.ar.customer.phone,
            }
          : null,
        sale: p.ar?.sale
          ? {
              id: p.ar.sale.id,
              invoiceCode: p.ar.sale.invoiceCode,
              cancelledAt: p.ar.sale.cancelledAt ? p.ar.sale.cancelledAt.toISOString() : null,
            }
          : null,
        user: p.user
          ? {
              id: p.user.id,
              username: p.user.username,
              name: p.user.name,
            }
          : null,
        cancelledUser: p.cancelledUser
          ? {
              id: p.cancelledUser.id,
              username: p.cancelledUser.username,
              name: p.cancelledUser.name,
            }
          : null,
      })),
      nextSkip,
    })
  } catch (error: unknown) {
    const cashFailure = cashErrorResponse(error)
    if (cashFailure) return cashFailure
    console.error("Error en GET /api/payments:", error)
    return NextResponse.json({ error: getErrorMessage(error) || "Error al obtener pagos" }, { status: 500 })
  }
}

// POST /api/payments - Registrar pago
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request)
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }

    const body = await request.json()

    const currency = await getAccountOperatingCurrency(user.accountId)
    const amountCents = body.amountCents ?? (body.amount ? parseOperatingAmount(body.amount, currency) : undefined)
    
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > MAX_OPERATING_MINOR_AMOUNT) {
      return NextResponse.json({ error: "El monto debe ser mayor a 0" }, { status: 400 })
    }

    // Convertir paymentMethod al enum
    const methodMap: Record<string, PaymentMethod> = {
      EFECTIVO: PaymentMethod.EFECTIVO,
      TARJETA: PaymentMethod.TARJETA,
      TRANSFERENCIA: PaymentMethod.TRANSFERENCIA,
      OTRO: PaymentMethod.OTRO,
    }

    const method = methodMap[body.method || body.paymentMethod]
    if (!method) {
      return NextResponse.json({ error: "Método de pago inválido" }, { status: 400 })
    }

    // arId puede venir como arId, accountReceivableId, o saleId
    let arId = body.arId || body.accountReceivableId
    
    // Si viene saleId, buscar el AR correspondiente
    if (!arId && body.saleId) {
      const { prisma } = await import("@/lib/db")
      const ar = await prisma.accountReceivable.findFirst({
        where: {
          saleId: body.saleId,
          sale: { accountId: user.accountId },
        },
      })
      if (!ar) {
        return NextResponse.json({ error: "Cuenta por cobrar no encontrada" }, { status: 404 })
      }
      arId = ar.id
    }

    if (!arId) {
      return NextResponse.json({ error: "arId o saleId es requerido" }, { status: 400 })
    }

    const paymentResult = await cashRequest.run({
      trustedActor: user, deviceHash: cashDeviceHashFromRequest(request), expectedOperatingCurrency: readOperatingCurrencyHeader(request.headers),
    }, () => addPayment({
      cashOperation: body.cashOperation,
      arId,
      amountCents,
      method,
      transferBankName: body.transferBankName || null,
      treasuryAccountId: body.treasuryAccountId || null,
      note: body.note || null,
    }, user))

    // Obtener el pago completo para retornarlo
    const { prisma } = await import("@/lib/db")
    const payment = await prisma.payment.findUnique({
      where: { id: paymentResult.paymentId },
      include: { ar: { include: { sale: true } } },
    })

    if (!payment) {
      return NextResponse.json({ error: "Error al crear pago" }, { status: 500 })
    }

    return NextResponse.json({
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      receiptCode: payment.receiptCode,
      amountCents: payment.amountCents,
      method: payment.method,
      treasuryAccountId: payment.treasuryAccountId ?? null,
      transferBankName: payment.transferBankName,
      paidAt: payment.paidAt.toISOString(),
      appliedCents: paymentResult.appliedCents,
      newBalanceCents: paymentResult.newBalanceCents,
    }, { status: 201 })
  } catch (error: unknown) {
    const cashFailure = cashErrorResponse(error)
    if (cashFailure) return cashFailure
    console.error("Error en POST /api/payments:", error)
    return NextResponse.json(
      { error: getErrorMessage(error) || "Error al registrar pago" },
      { status: 500 }
    )
  }
}
