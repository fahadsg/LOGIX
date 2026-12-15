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
