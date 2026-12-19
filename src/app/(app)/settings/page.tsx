import { getCurrentUser } from "@/lib/auth"
import { requireModuleAccess } from "@/lib/module-access"
import { redirect } from "next/navigation"
import { SettingsClient } from "./settings-client"
import { getAccountOperatingCurrency, operatingCurrencySelectionEnabled } from "@/lib/account-operating-currency"
import { OperatingCurrencySettings } from "./operating-currency-settings"

// Evitar prerender durante el build
export const dynamic = "force-dynamic"

export default async function SettingsPage() {
  await requireModuleAccess("canAccessSettings")

  const user = await getCurrentUser()
  
  if (!user) {
    redirect("/login")
  }

  const currency = operatingCurrencySelectionEnabled() ? await getAccountOperatingCurrency(user.accountId) : null
  const currencySection = currency && <OperatingCurrencySettings key={currency.revision + ":" + currency.locked} initial={currency} isOwner={user.isOwner} />
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Ajustes</h1>
        <p className="text-sm text-muted-foreground">Configuraciones del sistema.</p>
      </div>
      <SettingsClient
        currencySection={currencySection}
        currentUserId={user.id}
        isOwner={user.isOwner}
        role={user.role}
        canManageUsers={user.canManageUsers}
        canViewAuditLogs={user.canViewAuditLogs}
        canManageSettings={user.canManageSettings}
      />
    </div>
  )
}
