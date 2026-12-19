import Link from "next/link"
import { redirect } from "next/navigation"
import { DollarSign, CreditCard, TrendingUp, Receipt, Wallet, AlertTriangle, Clock3 } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { getOperatingMoneyFormatter } from "@/lib/account-operating-currency"
import { cn } from "@/lib/utils"
import { getCurrentUser } from "@/lib/auth"
import { getDashboardFallbackPath, hasPermission } from "@/lib/permissions"

import { getDashboardStats, getSalesChartData } from "./actions"
import { SalesChart } from "./sales-chart"
import { getAccountOnboardingState } from "../onboarding/actions"
import { OnboardingCard } from "./onboarding-card"
import { OnboardingActivationModal } from "./onboarding-activation-modal"
import { NoModuleAccess } from "./no-module-access"

// Marcar como dinámica para evitar prerender (requiere autenticación)
export const dynamic = "force-dynamic"

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ onboarding?: string | string[] }>
}) {
  const user = await getCurrentUser()
  const formatMoney = await getOperatingMoneyFormatter(user?.accountId)
  if (!user) redirect("/select-user")

  // Resolver el acceso antes de consultar estadísticas u onboarding: ocultar el
  // menú no protege los datos ni evita el 404 al entrar directamente al dashboard.
  if (!hasPermission(user, "canAccessDashboard")) {
    const destination = getDashboardFallbackPath(user)
    if (destination) redirect(destination)
    return <NoModuleAccess />
  }

  const params = await searchParams
  const onboardingRaw = params.onboarding
  const onboarding = Array.isArray(onboardingRaw) ? onboardingRaw[0] : onboardingRaw
  const [stats, chartData, onboardingState] = await Promise.all([
    getDashboardStats(),
    getSalesChartData(7),
    getAccountOnboardingState(),
  ])

  return (
    <div className="grid gap-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Resumen de ventas, inventario y cuentas por cobrar.</p>
        </div>
        <Button asChild variant="secondary" className="w-full sm:w-auto">
          <Link href="/daily-close">Ver cuadre diario</Link>
        </Button>
      </div>

      <OnboardingCard
        state={onboardingState}
        showProductNavGuide={onboarding === "product" && onboardingState.phase === "PRODUCT"}
        showSaleNavGuide={onboarding === "sale" && onboardingState.phase === "DEMO_SALE"}
      />
      {onboarding === "welcome" && onboardingState.phase === "DEMO_SALE" ? (
        <OnboardingActivationModal stage="SALE" accountId={onboardingState.accountId} />
      ) : null}
      {onboarding === "product-ready" && onboardingState.phase === "PRODUCT" ? (
        <OnboardingActivationModal stage="PRODUCT" accountId={onboardingState.accountId} />
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="border-l-4 border-l-purple-primary">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Venta total</CardTitle>
            <DollarSign className="h-5 w-5 text-purple-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-purple-primary">{formatMoney(stats.salesTodayCents)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{stats.salesTodayCount} facturas</div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-green-600">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Venta al contado</CardTitle>
            <Receipt className="h-5 w-5 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-green-600">{formatMoney(stats.salesCashCents)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{stats.salesCashCount} facturas</div>
          </CardContent>
        </Card>
        <Card className="border-l-4" style={{ borderLeftColor: 'rgb(253, 186, 116)' }}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Venta a crédito</CardTitle>
            <CreditCard className="h-5 w-5" style={{ color: 'rgb(253, 186, 116)' }} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold" style={{ color: 'rgb(253, 186, 116)' }}>{formatMoney(stats.salesCreditCents)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{stats.salesCreditCount} facturas</div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-blue-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cobros hoy</CardTitle>
            <TrendingUp className="h-5 w-5 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-blue-500">{formatMoney(stats.paymentsTodayCents)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{stats.paymentsTodayCount} pagos</div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-orange-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Gastos operativos</CardTitle>
            <DollarSign className="h-5 w-5 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-orange-500">
              {stats.operatingExpensesTodayCents > 0
                ? `-${formatMoney(stats.operatingExpensesTodayCents)}`
                : formatMoney(stats.operatingExpensesTodayCents)}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{stats.operatingExpensesTodayCount} gastos hoy</div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-red-600">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Cuentas por cobrar</CardTitle>
            <Wallet className="h-5 w-5 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-red-600">{formatMoney(stats.arOpenCents)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{stats.arOpenCount} facturas</div>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-rose-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Facturas vencidas</CardTitle>
            <Clock3 className="h-5 w-5 text-rose-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-rose-500">{stats.arOverdueCount}</div>
            <div className="mt-1 text-xs text-muted-foreground">facturas</div>
          </CardContent>
        </Card>
        <Card className={cn("border-l-4", stats.lowStockCount > 0 ? "border-l-red-500" : "border-l-gray-300")}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Stock bajo</CardTitle>
            <AlertTriangle className={cn("h-5 w-5", stats.lowStockCount > 0 ? "text-red-500" : "text-gray-400")} />
          </CardHeader>
          <CardContent>
            <div className={cn("text-2xl font-semibold", stats.lowStockCount > 0 ? "text-red-500" : "text-muted-foreground")}>{stats.lowStockCount}</div>
            <div className="mt-1 text-xs text-muted-foreground">productos</div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-t-2 border-t-purple-primary/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-purple-primary" />
            Ventas de los últimos 7 días
          </CardTitle>
        </CardHeader>
        <CardContent>
          <SalesChart data={chartData} />
        </CardContent>
      </Card>
    </div>
  )
}
