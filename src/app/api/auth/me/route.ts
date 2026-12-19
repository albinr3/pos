import { NextRequest, NextResponse } from "next/server"
import { getCurrentUserFromRequest } from "../../_helpers/auth"
import { getAccountOperatingCurrency } from "@/lib/account-operating-currency"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  const user = await getCurrentUserFromRequest(request)

  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 })
  }

  const operatingCurrency = await getAccountOperatingCurrency(user.accountId)
  return NextResponse.json({ user, operatingCurrency }, { headers: { "Cache-Control": "private, no-store" } })
}
