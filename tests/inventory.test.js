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

describe('pick allocation', () => {
  const loc = (code, cap = 10) => ({ id: `W/${code}`, warehouseId: 'W', code, capacityPallets: cap })
  const base = {
    products: [{ id: 'P', unitsPerPallet: 1 }],
    locations: [loc('A-01'), loc('A-02'), loc('A-03')],
    stock: [
      { id: 'P@W/A-01', productId: 'P', locationId: 'W/A-01', quantity: 5 },
      { id: 'P@W/A-02', productId: 'P', locationId: 'W/A-02', quantity: 20 },
      { id: 'P@W/A-03', productId: 'P', locationId: 'W/A-03', quantity: 8 },
    ],
    orders: [], orderLines: [], picks: [],
  }
  it('takes everything from the smallest location that covers it', async () => {
    const { allocate } = await import('../src/data/inventory.js')
    expect(allocate(base, 'W', 'P', 7)).toEqual({ picks: [{ locationId: 'W/A-03', quantity: 7 }], short: 0 })
  })
  it('splits over the largest locations and reports a shortage', async () => {
    const { allocate } = await import('../src/data/inventory.js')
    expect(allocate(base, 'W', 'P', 30)).toEqual({ picks: [{ locationId: 'W/A-02', quantity: 20 }, { locationId: 'W/A-03', quantity: 8 }, { locationId: 'W/A-01', quantity: 2 }], short: 0 })
    expect(allocate(base, 'W', 'P', 40).short).toBe(7)
  })
  it("respects other orders' reservations but not the order's own", async () => {
    const { allocate, availableQty } = await import('../src/data/inventory.js')
    const d = { ...base, orders: [{ id: 'O1', status: 'Picking' }, { id: 'O2', status: 'Shipped' }],
      orderLines: [{ id: 'O1/1', orderId: 'O1', productId: 'P' }, { id: 'O2/1', orderId: 'O2', productId: 'P' }],
      picks: [{ id: 'x', lineId: 'O1/1', locationId: 'W/A-02', quantity: 18 }, { id: 'y', lineId: 'O2/1', locationId: 'W/A-03', quantity: 8 }] }
    expect(availableQty(d, 'W', 'P')).toBe(15) // 33 − 18 reserved by O1; shipped O2 reserves nothing
    expect(availableQty(d, 'W', 'P', 'O1')).toBe(33)
    expect(allocate(d, 'W', 'P', 7).picks).toEqual([{ locationId: 'W/A-03', quantity: 7 }])
  })
})
