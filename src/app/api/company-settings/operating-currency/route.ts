import { revalidatePath } from "next/cache"
import { NextRequest, NextResponse } from "next/server"
import {
  changeAccountOperatingCurrency,
  getAccountOperatingCurrency,
  OperatingCurrencyError,
  operatingCurrencySelectionEnabled,
} from "@/lib/account-operating-currency"
import { corsHeaders } from "@/lib/mobile-clerk-auth"
import { getCurrentUserFromRequest } from "../../_helpers/auth"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const headers = {
  ...corsHeaders,
  "Cache-Control": "private, no-store",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Clerk-Authorization, X-SubUser-Token, X-Operating-Currency",
}

export function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: { ...headers, "X-Operating-Currency-Selection": operatingCurrencySelectionEnabled() ? "enabled" : "disabled" },
  })
}

export async function GET(request: NextRequest) {
  const actor = await getCurrentUserFromRequest(request)
  if (!actor) return NextResponse.json({ error: "No autenticado" }, { status: 401, headers })
  const operatingCurrency = await getAccountOperatingCurrency(actor.accountId)
  return NextResponse.json({
    operatingCurrency,
    canChange: actor.isOwner && operatingCurrencySelectionEnabled() && !operatingCurrency.locked,
  }, { headers })
}

export async function PUT(request: NextRequest) {
  const actor = await getCurrentUserFromRequest(request)
  if (!actor) return NextResponse.json({ error: "No autenticado" }, { status: 401, headers })
  const input = await request.json().catch(() => null)
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400, headers })
  }
  try {
    const operatingCurrency = await changeAccountOperatingCurrency(actor, input)
    revalidatePath("/", "layout")
    return NextResponse.json({ operatingCurrency, canChange: !operatingCurrency.locked }, { headers })
  } catch (error) {
    if (error instanceof OperatingCurrencyError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    }
    throw error
  }
}
