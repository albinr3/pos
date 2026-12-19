import { purchaseSummaryLabels, purchaseFilterDescription } from "@/lib/purchase-report-labels"
import type { PurchaseReport } from "@/lib/purchase-reports"
import { formatRD } from "@/lib/money"
import { defaultOperatingCurrency, formatOperatingAmount, operatingAmountToMajor } from "@/lib/operating-currency"
import { PurchaseError } from "@/lib/purchase-credit"

export async function purchaseReportResponse(report: PurchaseReport, format: string, currency = defaultOperatingCurrency) {
  const label = currency.code === "DOP" ? "RD$" : currency.code
  const toMajor = (value: number) => operatingAmountToMajor(value, currency)
  const formatMoney = currency.code === "DOP" ? formatRD : (value: number) => formatOperatingAmount(value, currency, true)
  const values = report.data.map(row => report.columns.map(c => c.type === "money" ? toMajor(Number(row[c.key] ?? 0)) : row[c.key] ?? ""))
  const summary = Object.entries(report.summary).map(([key, value]) => [purchaseSummaryLabels[key] || key, key.endsWith("Cents") ? toMajor(value) : value])
  if (format === "xlsx") {
    const XLSX = await import("xlsx")
    const workbook = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet([[report.title], ["Saldos actuales · Importes en " + label], ["Generado", report.generatedAt], ["Filtros", purchaseFilterDescription(report.filters)], [], report.columns.map(c => c.label), ...values, [], ["Resumen"], ...summary])
    sheet["!cols"] = report.columns.map(() => ({ wch: 24 }))
    for (let r = 6; r < 6 + values.length; r++) report.columns.forEach((c, col) => { const cell = sheet[XLSX.utils.encode_cell({ r, c: col })]; if (cell && c.type === "money") cell.z = '#,##0.00' })
    XLSX.utils.book_append_sheet(workbook, sheet, "Reporte")
    if (report.providers.length) XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Proveedor", "Total original " + label, "Pendiente actual " + label], ...report.providers.map(p => [p.name, toMajor(p.totalCents), toMajor(p.balanceCents)])]), "Por proveedor")
    return new Response(XLSX.write(workbook, { type: "array", bookType: "xlsx" }), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="reporte-proveedores.xlsx"', "Cache-Control": "no-store" } })
  }
  if (format === "pdf") {
    const { default: jsPDF } = await import("jspdf")
    const { default: autoTable } = await import("jspdf-autotable")
    const doc = new jsPDF({ orientation: "landscape" })
    doc.setFontSize(16); doc.text(report.title, 14, 15)
    doc.setFontSize(9); doc.text(`Saldos actuales · Importes ${label} · ${report.generatedAt}`, 14, 22)
    const filterLines = doc.splitTextToSize(`Filtros: ${purchaseFilterDescription(report.filters)}`, 265)
    doc.text(filterLines, 14, 28)
    autoTable(doc, { startY: 31 + filterLines.length * 4, head: [report.columns.map(c => c.label)], body: report.data.map(row => report.columns.map(c => c.type === "money" ? formatMoney(Number(row[c.key] ?? 0)) : String(row[c.key] ?? ""))), styles: { fontSize: 7, overflow: "linebreak" } })
    doc.addPage(); doc.setFontSize(14); doc.text("Resumen del reporte", 14, 16)
    autoTable(doc, { startY: 23, head: [["Concepto", "Total"]], body: Object.entries(report.summary).map(([key, value]) => [purchaseSummaryLabels[key] || key, key.endsWith("Cents") ? formatMoney(value) : String(value)]) })
    if (report.providers.length) { doc.addPage(); doc.text("Resumen por proveedor", 14, 16); autoTable(doc, { startY: 23, head: [["Proveedor", "Total original", "Pendiente actual"]], body: report.providers.map(p => [p.name, formatMoney(p.totalCents), formatMoney(p.balanceCents)]) }) }
    return new Response(new Uint8Array(doc.output("arraybuffer")), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="reporte-proveedores.pdf"', "Cache-Control": "no-store" } })
  }
  throw new PurchaseError("INVALID_FORMAT", "Usa format=json, xlsx o pdf")
}
