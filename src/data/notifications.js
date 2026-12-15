import { isOverdue } from './mock.js'
import { can } from './roles.js'
import { warehousePallets, isReceiptOverdue, OPEN_RECEIPT, todayStr, isOrderLate, OPEN_ORDER, expiringStock, lowStock, daysUntil } from './inventory.js'

// Derived from current data, so they're always in sync. "Read" state is kept per browser.
export function buildNotifications(data, user) {
  if (!data || !user) return []
  const out = []
  const staff = can(user, 'shipments:dispatch')
  for (const s of data.shipments) {
    if (s.status === 'Delayed') out.push({ key: `delay:${s.id}`, tone: 'bad', text: ['{id} is delayed', { id: s.id }], to: `/shipments/${s.id}` })
    if (!staff && s.status === 'Out for delivery') out.push({ key: `ofd:${s.id}`, tone: 'info', text: ['{id} is out for delivery', { id: s.id }], to: `/shipments/${s.id}` })
    if (staff && s.status === 'Pending' && s.mode === 'Road' && !s.vehicleId)
      out.push({ key: `assign:${s.id}`, tone: 'info', text: ['{id} needs a vehicle', { id: s.id }], to: `/shipments/${s.id}` })
  }
  // Last-mile: second visits that are due (staff) and doors where nobody answered (customers).
  for (const d of data.deliveries || []) {
    const last = (d.attempts || []).at(-1)
    if (staff && d.status === 'NoAnswer' && d.nextAttemptAt && new Date(d.nextAttemptAt) <= new Date())
      out.push({ key: `retry:${d.id}:${d.nextAttemptAt}`, tone: 'warn', text: ['Second visit due for {id}', { id: d.id }], to: `/deliveries/route/${d.driverId}?city=${d.city}&day=${d.day}` })
    if (!staff && user.role === 'customer' && last?.result === 'no_answer' && ['NoAnswer', 'Pending'].includes(d.status))
      out.push({ key: `noanswer:${d.id}:${last.at}`, tone: 'warn', text: ['Nobody answered the door for {id}; we will try again', { id: d.shipmentId || d.reference }], to: d.shipmentId ? `/shipments/${d.shipmentId}` : '/' })
  }
  if (can(user, 'billing')) {
    for (const i of data.invoices) {
      if (isOverdue(i)) out.push({ key: `overdue:${i.id}`, tone: 'bad', text: ['Invoice {id} is overdue', { id: i.id }], to: `/billing/${i.id}` })
      else if (user.role === 'customer' && i.status === 'Unpaid') out.push({ key: `unpaid:${i.id}`, tone: 'info', text: ['Invoice {id} is awaiting payment', { id: i.id }], to: `/billing/${i.id}` })
    }
  }
  if (can(user, 'fleet')) {
    for (const v of data.vehicles)
      if (v.status !== 'Maintenance' && v.nextServiceKm - v.odometerKm < 3000)
        out.push({ key: `service:${v.id}:${v.nextServiceKm}`, tone: 'warn', text: ['{id} is due for service', { id: v.id }], to: '/fleet' })
  }
  if (can(user, 'warehouses')) {
    for (const w of data.warehouses)
      if (w.capacityPallets && warehousePallets(data, w) / w.capacityPallets >= 0.9)
        out.push({ key: `full:${w.id}`, tone: 'warn', text: ['{name} is over 90% full', { name: w.name }], to: '/warehouses' })
  }
  if (can(user, 'inventory')) {
    const today = todayStr()
    for (const r of data.receipts || []) {
      if (isReceiptOverdue(r, today)) out.push({ key: `rcv-late:${r.id}`, tone: 'warn', text: ['Receipt {id} is late', { id: r.id }], to: `/receiving/${r.id}` })
      else if (OPEN_RECEIPT.includes(r.status) && r.expectedAt === today)
        out.push({ key: `rcv-today:${r.id}`, tone: 'info', text: ['Receipt {id} is expected today', { id: r.id }], to: `/receiving/${r.id}` })
    }
    for (const o of data.orders || []) {
      if (isOrderLate(o, today)) out.push({ key: `ord-late:${o.id}`, tone: 'warn', text: ['Order {id} is past its required date', { id: o.id }], to: `/orders/${o.id}` })
      else if (OPEN_ORDER.includes(o.status) && o.requiredAt === today)
        out.push({ key: `ord-today:${o.id}`, tone: 'info', text: ['Order {id} must ship today', { id: o.id }], to: `/orders/${o.id}` })
      else if (o.status === 'Open') out.push({ key: `ord-open:${o.id}`, tone: 'info', text: ['Order {id} is waiting for a pick list', { id: o.id }], to: `/orders/${o.id}` })
    }
  }
  // Stock alerts, one per product: expired lots, lots expiring within 30 days, stock at the reorder level.
  // Staff see all; customers see their own goods.
  if (can(user, 'inventory') || user.role === 'customer') {
    const own = new Set((data.products || []).filter((p) => user.role !== 'customer' || p.customerId === user.customerId).map((p) => p.id))
    const sku = (id) => data.products.find((p) => p.id === id)?.sku || id
    const seen = new Set()
    for (const s of expiringStock(data, 30, todayStr())) {
      if (!own.has(s.productId)) continue
      const expired = daysUntil(s.expiresOn, todayStr()) < 0
      const key = `${expired ? 'expired' : 'expiring'}:${s.productId}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(expired
        ? { key: `${key}:${s.expiresOn}`, tone: 'bad', text: ['{sku} has expired stock', { sku: sku(s.productId) }], to: user.role === 'customer' ? '/stock' : '/reports?tab=expiry' }
        : { key: `${key}:${s.expiresOn}`, tone: 'warn', text: ['{sku} has a lot expiring soon', { sku: sku(s.productId) }], to: user.role === 'customer' ? '/stock' : '/reports?tab=expiry' })
    }
    for (const p of lowStock(data))
      if (own.has(p.id)) out.push({ key: `low:${p.id}`, tone: 'warn', text: ['{sku} is at or below its reorder level', { sku: p.sku }], to: user.role === 'customer' ? '/stock' : '/reports?tab=low' })
  }
  if (user.role === 'customer') {
    // Your dispatch request went out in the last three days.
    const since = new Date(Date.now() - 3 * 86400000).toISOString()
    for (const o of data.orders || [])
      if (o.status === 'Shipped' && o.shippedAt >= since)
        out.push({ key: `ord-shipped:${o.id}`, tone: 'info', text: ['Order {id} has shipped', { id: o.id }], to: `/orders/${o.id}` })
  }
  const rank = { bad: 0, warn: 1, info: 2 }
  return out.sort((a, b) => rank[a.tone] - rank[b.tone])
}
