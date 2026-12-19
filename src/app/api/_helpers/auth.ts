import { NextRequest } from "next/server"
import { getCurrentUser, getClerkUserIdFromToken, getSubUserSession } from "@/lib/auth"
import { matchesOperatingCurrency, readOperatingCurrencyHeader } from "@/lib/operating-currency"

const currencyBootstrapPaths = new Set(["/api/auth/me", "/api/company-settings/operating-currency", "/api/company-settings"])

/**
 * Helper para obtener el usuario actual desde un request
 * Lee el token JWT del header X-SubUser-Token (para móvil) o de cookies (para web)
 * Para móvil, también verifica el token de Clerk desde Authorization o X-Clerk-Authorization
 */
export async function getCurrentUserFromRequest(request: NextRequest) {
  const subUserToken = request.headers.get("X-SubUser-Token")
  
  // Si hay token de subusuario pero no hay sesión de Clerk activa,
  // intentar obtener el token de Clerk desde los headers
  let authHeader = 
    request.headers.get("X-Clerk-Authorization") || 
    request.headers.get("x-clerk-authorization") ||
    request.headers.get("Authorization") || 
    request.headers.get("authorization")

  // Si hay authHeader, verificar el clerkUserId
  if (authHeader && subUserToken) {
    const clerkUserId = await getClerkUserIdFromToken(authHeader)

    if (!clerkUserId) {
      return null
    }
    
    // Validar que el subUserToken corresponde a una cuenta válida
    const session = await getSubUserSession(subUserToken)

    if (!session) {
      return null
    }
    
    // Obtener el usuario completo de la base de datos
    const prisma = (await import("@/lib/db")).prisma
    const user = await prisma.user.findFirst({
      where: {
        // La cuenta de Clerk y el empleado activo deben pertenecer al mismo negocio.
        account: { clerkUserId, deletionRequestedAt: null },
        isActive: true,
        id: session.userId,
        accountId: session.accountId,
      },
      include: { account: { select: { operatingCurrency: true, operatingCurrencyRevision: true } } },
    })
    
    if (!user) {
      return null
    }
    // Un cliente anterior al contrato puede leer la configuración, pero no operar con otra unidad.
    const current = {
      code: user.account?.operatingCurrency ?? "DOP",
      revision: user.account?.operatingCurrencyRevision ?? 0,
    }
    const pathname = request.nextUrl.pathname
    // El ajuste valida la revisión dentro de su transacción. Una revisión vencida
    // debe devolver el conflicto de configuración, sin hacerse pasar por sesión expirada.
    const isBootstrap = (currencyBootstrapPaths.has(pathname) && request.method === "GET") ||
      (pathname === "/api/company-settings/operating-currency" && request.method === "PUT")
    if (!isBootstrap && !matchesOperatingCurrency(current, readOperatingCurrencyHeader(request.headers))) return null

    return {
      id: user.id,
      accountId: user.accountId,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role,
      isOwner: user.isOwner,
      canAccessSales: user.canAccessSales,
      canAccessDashboard: user.canAccessDashboard,
      canAccessReturns: user.canAccessReturns,
      canAccessProducts: user.canAccessProducts,
      canAccessAccountsReceivable: user.canAccessAccountsReceivable,
      canAccessPayments: user.canAccessPayments,
      canAccessDailyClose: user.canAccessDailyClose,
      canAccessReports: user.canAccessReports,
      canAccessShippingLabels: user.canAccessShippingLabels,
      canAccessBilling: user.canAccessBilling,
      canAccessSettings: user.canAccessSettings,
      canOverridePrice: user.canOverridePrice,
      canCancelSales: user.canCancelSales,
      canCancelReturns: user.canCancelReturns,
      canCancelPayments: user.canCancelPayments,
      canEditSales: user.canEditSales,
      canEditProducts: user.canEditProducts,
      canChangeSaleType: user.canChangeSaleType,
      canSellWithoutStock: user.canSellWithoutStock,
      canManageBackups: user.canManageBackups,
      canViewProductCosts: user.canViewProductCosts,
      canViewProfitReport: user.canViewProfitReport,
      canAdjustInventory: user.canAdjustInventory,
      canManageCategories: user.canManageCategories,
      canAccessAccountsPayable: user.canAccessAccountsPayable,
      canRegisterSupplierPayments: user.canRegisterSupplierPayments,
      canCancelSupplierPayments: user.canCancelSupplierPayments,
      canManagePurchases: user.canManagePurchases,
      canCancelPurchases: user.canCancelPurchases,
      canManageSuppliers: user.canManageSuppliers,
      canManageCustomers: user.canManageCustomers,
      canApproveCredit: user.canApproveCredit,
      canManageExpenses: user.canManageExpenses,
      canCancelExpenses: user.canCancelExpenses,
      canManageQuotes: user.canManageQuotes,
      canApplyDiscounts: user.canApplyDiscounts,
      canViewAuditLogs: user.canViewAuditLogs,
      canManageUsers: user.canManageUsers,
      canManageSettings: user.canManageSettings,
      canViewTreasury: user.canViewTreasury,
      canManageTreasuryAccounts: user.canManageTreasuryAccounts,
      canCreateTreasuryTransfers: user.canCreateTreasuryTransfers,
      canReverseTreasuryTransfers: user.canReverseTreasuryTransfers,
      canOperateCashShifts: user.canOperateCashShifts,
      canViewAllCashShifts: user.canViewAllCashShifts,
      canManageCashShifts: user.canManageCashShifts,
      canRecordCashMovements: user.canRecordCashMovements,
    }
  }
  // Si no hay headers de Clerk, usar el método normal (para web)
  return await getCurrentUser(subUserToken)
}
