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
