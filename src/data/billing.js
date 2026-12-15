// Warehouse service charges: storage per pallet-day, handling per pallet received and shipped.
import { goodQty, palletsOf } from './inventory.js'
import { activeInvoices } from './zatca.js'

export const SERVICE_CODES = ['storage', 'inbound', 'outbound']
const money = (n) => Math.round(n * 100) / 100
const rateOf = (rates, code) => Number((rates || []).find((r) => r.code === code)?.rate) || 0

// What a customer owes for warehouse services not yet on an invoice. Storage runs from the day after the
// customer's last billed period up to `until` (YYYY-MM-DD, normally yesterday, as today isn't over).
// Returns { periodFrom, periodTo, lines: [{ code, quantity, rate, amount, refs?, from?, to? }], amount }.
export function unbilledServices(d, customerId, until) {
  const invoices = activeInvoices(d.invoices).filter((i) => i.customerId === customerId)
  const lastTo = invoices.reduce((m, i) => (i.periodTo && i.periodTo > m ? i.periodTo : m), '')
  const billed = new Set(invoices.flatMap((i) => (i.serviceLines || []).flatMap((l) => l.refs || [])))
  const products = new Map((d.products || []).map((p) => [p.id, p]))
  const lines = []

  const days = (d.storageDays || []).filter((s) => s.customerId === customerId && s.day > lastTo && s.day <= until)
    .sort((a, b) => a.day.localeCompare(b.day))
  const palletDays = days.reduce((n, s) => n + s.pallets, 0)
  if (palletDays > 0) {
    const rate = rateOf(d.serviceRates, 'storage')
    lines.push({ code: 'storage', quantity: palletDays, rate, amount: money(palletDays * rate), from: days[0].day, to: days.at(-1).day })
  }

  const receipts = (d.receipts || []).filter((r) => r.customerId === customerId && r.status === 'Completed' && !billed.has(r.id))
  const inPallets = receipts.reduce((n, r) => n + (d.receiptLines || []).filter((l) => l.receiptId === r.id)
    .reduce((m, l) => m + palletsOf(goodQty(l), products.get(l.productId)), 0), 0)
  if (inPallets > 0) {
    const rate = rateOf(d.serviceRates, 'inbound')
    lines.push({ code: 'inbound', quantity: inPallets, rate, amount: money(inPallets * rate), refs: receipts.map((r) => r.id) })
  }

  const orders = (d.orders || []).filter((o) => o.customerId === customerId && o.status === 'Shipped' && !billed.has(o.id))
  const outPallets = orders.reduce((n, o) => n + (d.orderLines || []).filter((l) => l.orderId === o.id).reduce((m, l) => {
    const picked = (d.picks || []).filter((p) => p.lineId === l.id).reduce((q, p) => q + p.pickedQty, 0)
    return m + palletsOf(picked, products.get(l.productId))
  }, 0), 0)
  if (outPallets > 0) {
    const rate = rateOf(d.serviceRates, 'outbound')
    lines.push({ code: 'outbound', quantity: outPallets, rate, amount: money(outPallets * rate), refs: orders.map((o) => o.id) })
  }

  return {
    periodFrom: days[0]?.day || null,
    periodTo: lines.length ? until : null,
    lines,
    amount: money(lines.reduce((n, l) => n + l.amount, 0)),
  }
}

// The day before `day` (YYYY-MM-DD).
export const dayBefore = (day) => {
  const x = new Date(`${day}T12:00:00Z`)
  x.setUTCDate(x.getUTCDate() - 1)
  return x.toISOString().slice(0, 10)
}
