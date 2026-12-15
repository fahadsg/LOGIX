// Pure inventory helpers: pallet counts and warehouse utilization from stock.

export const palletsOf = (quantity, product) => Math.ceil(quantity / Math.max(1, product?.unitsPerPallet || 1))

export const stockId = (productId, locationId) => `${productId}@${locationId}`
export const locationId = (warehouseId, code) => `${warehouseId}/${code}`

// A warehouse with storage locations counts its pallets from stock; otherwise the number is entered by hand.
export const isTracked = (data, warehouseId) => (data.locations || []).some((l) => l.warehouseId === warehouseId)

const productMap = (data) => new Map((data.products || []).map((p) => [p.id, p]))

export function locationPallets(data, locId) {
  const byId = productMap(data)
  return data.stock.filter((s) => s.locationId === locId).reduce((n, s) => n + palletsOf(s.quantity, byId.get(s.productId)), 0)
}

export function warehousePallets(data, w) {
  if (!isTracked(data, w.id)) return w.usedPallets
  const locs = new Set(data.locations.filter((l) => l.warehouseId === w.id).map((l) => l.id))
  const byId = productMap(data)
  return data.stock.filter((s) => locs.has(s.locationId)).reduce((n, s) => n + palletsOf(s.quantity, byId.get(s.productId)), 0)
}

// 'A', 3 bays, start 1 → A-01, A-02, A-03
export const bayCodes = (zone, count, start = 1) =>
  Array.from({ length: count }, (_, i) => `${zone.trim().toUpperCase()}-${String(start + i).padStart(2, '0')}`)

// Good units of a receipt line (damaged units are not put into stock).
export const goodQty = (line) => Math.max(0, (Number(line.receivedQty) || 0) - (Number(line.damagedQty) || 0))

// Put-away suggestion for `qty` units of `product` in a warehouse. `planned`: Map locationId → pallets
// already planned there by other lines. Prefers a location that already holds the product and has room,
// then the emptiest location with room, then the one with the most free space.
export function suggestLocation(data, warehouseId, product, qty, planned = new Map()) {
  const need = palletsOf(qty, product)
  const locs = (data.locations || []).filter((l) => l.warehouseId === warehouseId)
  if (!locs.length) return null
  const free = (l) => l.capacityPallets - locationPallets(data, l.id) - (planned.get(l.id) || 0)
  const holds = new Set((data.stock || []).filter((s) => s.productId === product?.id).map((s) => s.locationId))
  const byCode = (a, b) => a.code.localeCompare(b.code)
  const same = locs.filter((l) => holds.has(l.id) && free(l) >= need).sort(byCode)[0]
  if (same) return same.id
  const roomy = locs.filter((l) => free(l) >= need).sort((a, b) => free(b) - free(a) || byCode(a, b))[0]
  if (roomy) return roomy.id
  return [...locs].sort((a, b) => free(b) - free(a) || byCode(a, b))[0].id
}

// ── receipts
export const OPEN_RECEIPT = ['Expected', 'Receiving']
// Local calendar day as YYYY-MM-DD (receipts are planned by day, not time).
export const todayStr = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
export const isReceiptOverdue = (r, today = todayStr()) => OPEN_RECEIPT.includes(r.status) && !!r.expectedAt && r.expectedAt < today

// ── dispatch
export const OPEN_ORDER = ['Open', 'Picking']
export const pickId = (lineId, locId) => `${lineId}@${locId}`

// Units of a product reserved at each location by pick lists of orders still being picked
// (optionally ignoring one order). Map locationId → units.
export function reservedByLocation(data, productId, exceptOrderId) {
  const picking = new Set((data.orders || []).filter((o) => o.status === 'Picking' && o.id !== exceptOrderId).map((o) => o.id))
  const lines = new Map((data.orderLines || []).filter((l) => l.productId === productId && picking.has(l.orderId)).map((l) => [l.id, l]))
  const out = new Map()
  for (const p of data.picks || []) if (lines.has(p.lineId)) out.set(p.locationId, (out.get(p.locationId) || 0) + p.quantity)
  return out
}

// Stock of a product per location in a warehouse, minus what other pick lists reserved.
export function availableByLocation(data, warehouseId, productId, exceptOrderId) {
  const locs = new Map((data.locations || []).filter((l) => l.warehouseId === warehouseId).map((l) => [l.id, l]))
  const reserved = reservedByLocation(data, productId, exceptOrderId)
  return (data.stock || [])
    .filter((s) => s.productId === productId && locs.has(s.locationId))
    .map((s) => ({ locationId: s.locationId, code: locs.get(s.locationId).code, quantity: s.quantity - (reserved.get(s.locationId) || 0) }))
    .filter((x) => x.quantity > 0)
}

export const availableQty = (data, warehouseId, productId, exceptOrderId) =>
  availableByLocation(data, warehouseId, productId, exceptOrderId).reduce((n, x) => n + x.quantity, 0)

// Chooses where to pick `qty` units: one location that covers it all if possible (the smallest such,
// to keep fuller ones intact), otherwise the largest first, so the picker visits as few places as possible.
// Returns { picks: [{ locationId, quantity }], short }.
export function allocate(data, warehouseId, productId, qty, exceptOrderId) {
  const avail = availableByLocation(data, warehouseId, productId, exceptOrderId)
  const one = avail.filter((a) => a.quantity >= qty).sort((a, b) => a.quantity - b.quantity || a.code.localeCompare(b.code))[0]
  if (one) return { picks: [{ locationId: one.locationId, quantity: qty }], short: 0 }
  const picks = []
  let left = qty
  for (const a of avail.sort((x, y) => y.quantity - x.quantity || x.code.localeCompare(y.code))) {
    if (left <= 0) break
    const take = Math.min(left, a.quantity)
    picks.push({ locationId: a.locationId, quantity: take })
    left -= take
  }
  return { picks, short: left }
}

export const isOrderLate = (o, today = todayStr()) => OPEN_ORDER.includes(o.status) && !!o.requiredAt && o.requiredAt < today

// ── customer portal: stock seen without storage locations (location ids start with the warehouse id)
export const warehouseOf = (locId) => String(locId).split('/')[0]
export const onHand = (data, warehouseId, productId) =>
  (data.stock || []).filter((s) => s.productId === productId && warehouseOf(s.locationId) === warehouseId).reduce((n, s) => n + s.quantity, 0)
// Pallets a customer holds, counted per stock row (a part-filled pallet takes a whole slot), as the database does.
export function customerPallets(data, customerId) {
  const own = new Map((data.products || []).filter((p) => p.customerId === customerId).map((p) => [p.id, p]))
  return (data.stock || []).reduce((n, s) => (own.has(s.productId) ? n + palletsOf(s.quantity, own.get(s.productId)) : n), 0)
}
