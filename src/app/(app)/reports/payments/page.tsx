import Link from "next/link"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getOperatingMoneyFormatter } from "@/lib/account-operating-currency"
import { getCurrentUser } from "@/lib/auth"
import { formatPaymentWithBank } from "@/lib/payment-methods"

import { ReportDateRangeFilter } from "../filter-client"
import { getPaymentsReport } from "../actions"
import { DownloadPdfButton } from "@/components/app/download-pdf-button"

// Evitar prerender durante el build
export const dynamic = "force-dynamic"

export default async function PaymentsReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const sp = await searchParams
  const data = await getPaymentsReport({ from: sp.from, to: sp.to })
  const formatMoney = await getOperatingMoneyFormatter((await getCurrentUser())?.accountId)

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reporte de cobros</h1>
          <p className="text-sm text-muted-foreground">Abonos registrados por rango.</p>
        </div>
        <div className="flex items-center gap-2">
          <DownloadPdfButton />
          <ReportDateRangeFilter basePath="/reports/payments" />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Total: {formatMoney(data.totalCents)} ({data.count} pagos)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table className="min-w-[600px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Factura</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Método</TableHead>
                  <TableHead>Banco</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead className="text-right">Reimprimir</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.ar.sale.invoiceCode}</TableCell>
                    <TableCell>{p.ar.customer.name}</TableCell>
                    <TableCell>{formatPaymentWithBank(p.method, p.transferBankName)}</TableCell>
                    <TableCell>{p.transferBankName || "-"}</TableCell>
                    <TableCell className="text-right">{formatMoney(p.amountCents)}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/api/print/payment/${p.id}`} target="_blank">Recibo</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}

                {data.payments.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      Sin cobros en el rango.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
