import { describe, expect, it } from 'vitest'
import { bayCodes, goodQty, isTracked, locationPallets, palletsOf, suggestLocation, warehousePallets } from '../src/data/inventory.js'
import { seedLocations, seedProducts, seedStock, seedWarehouses } from '../src/data/mock.js'

const data = { products: seedProducts, locations: seedLocations, stock: seedStock }

describe('inventory', () => {
  it('rounds pallets up per product', () => {
    expect(palletsOf(0, { unitsPerPallet: 60 })).toBe(0)
    expect(palletsOf(1, { unitsPerPallet: 60 })).toBe(1)
    expect(palletsOf(121, { unitsPerPallet: 60 })).toBe(3)
    expect(palletsOf(5, undefined)).toBe(5)
  })

  it('counts tracked warehouses from stock and keeps the typed number for the rest', () => {
    for (const w of seedWarehouses) expect(warehousePallets(data, w)).toBe(w.usedPallets) // seed totals match
    const ruh = seedWarehouses.find((w) => w.id === 'WH-RUH')
    expect(isTracked(data, 'WH-RUH')).toBe(true)
    expect(isTracked(data, 'WH-JED')).toBe(false)
    expect(warehousePallets({ ...data, stock: [] }, ruh)).toBe(0)
    expect(warehousePallets({ products: [], locations: [], stock: [] }, ruh)).toBe(ruh.usedPallets)
  })

  it('never seeds a location over its capacity', () => {
    for (const l of seedLocations) expect(locationPallets(data, l.id)).toBeLessThanOrEqual(l.capacityPallets)
  })

  it('generates bay codes', () => {
    expect(bayCodes(' b', 3)).toEqual(['B-01', 'B-02', 'B-03'])
    expect(bayCodes('C', 2, 9)).toEqual(['C-09', 'C-10'])
  })
})

describe('put-away suggestion', () => {
  const p1 = seedProducts[0]
  it('prefers a location that already holds the product and has room', () => {
    const d = { ...data, locations: [...data.locations, { id: 'WH-JED/A-01', warehouseId: 'WH-JED', code: 'A-01', capacityPallets: 5 }, { id: 'WH-JED/A-02', warehouseId: 'WH-JED', code: 'A-02', capacityPallets: 50 }],
      stock: [...data.stock, { id: `${p1.id}@WH-JED/A-01`, productId: p1.id, locationId: 'WH-JED/A-01', quantity: p1.unitsPerPallet }] }
    expect(suggestLocation(d, 'WH-JED', p1, p1.unitsPerPallet * 2)).toBe('WH-JED/A-01') // 1 used + 2 ≤ 5
    expect(suggestLocation(d, 'WH-JED', p1, p1.unitsPerPallet * 10)).toBe('WH-JED/A-02') // too big for A-01
    expect(suggestLocation(d, 'WH-JED', p1, p1.unitsPerPallet * 40, new Map([['WH-JED/A-02', 20]]))).toBe('WH-JED/A-02') // most free anyway
  })
  it('uses the empty bays in a full warehouse and returns null without locations', () => {
    const fresh = { id: 'PRD-NEW', unitsPerPallet: 1 }
    expect(suggestLocation(data, 'WH-DOH', fresh, 80)).toBe('WH-DOH/B-09') // only the empty bays fit 80 pallets
    expect(suggestLocation(data, 'WH-DXB', p1, 60)).toBe(null)
  })
  it('counts good quantity', () => {
    expect(goodQty({ receivedQty: 10, damagedQty: 3 })).toBe(7)
    expect(goodQty({ receivedQty: '', damagedQty: 0 })).toBe(0)
  })
})
