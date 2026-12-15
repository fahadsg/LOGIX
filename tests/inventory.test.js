import { describe, expect, it } from 'vitest'
import { bayCodes, isTracked, locationPallets, palletsOf, warehousePallets } from '../src/data/inventory.js'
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
