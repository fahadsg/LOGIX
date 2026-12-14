import { describe, expect, it } from 'vitest'
import { buildInvoice, shipmentCharge, isOverdue, seedRateCard, seedInvoices, seedShipments, VAT_RATE } from '../src/data/mock.js'

const rates = seedRateCard
const customer = { id: 'CUS-X', paymentTermsDays: 30 }

describe('pricing', () => {
  it('charges base fee + per-kg rate by mode', () => {
    expect(shipmentCharge({ mode: 'Road', weightKg: 100 }, rates)).toBe(45 + 35)
    expect(shipmentCharge({ mode: 'Air', weightKg: 10 }, rates)).toBe(120 + 26)
    expect(shipmentCharge({ mode: 'Sea', weightKg: '1000' }, rates)).toBe(420) // weights may arrive as strings
  })

  it('charges nothing for an unknown mode instead of NaN', () => {
    expect(shipmentCharge({ mode: 'Rail', weightKg: 10 }, rates)).toBe(0)
  })
})

describe('invoices', () => {
  const ships = [{ id: 'A', mode: 'Road', weightKg: 100 }, { id: 'B', mode: 'Air', weightKg: 10 }]
  const inv = buildInvoice({ id: 'INV-1', customer, shipments: ships, rates, issuedAt: '2026-01-01T00:00:00.000Z' })

  it('adds VAT and totals correctly', () => {
    expect(inv.subtotal).toBe(226)
    expect(inv.vat).toBe(Math.round(226 * VAT_RATE * 100) / 100)
    expect(inv.total).toBe(Math.round((inv.subtotal + inv.vat) * 100) / 100)
  })

  it('freezes line amounts at issue time', () => {
    expect(inv.lineAmounts).toEqual({ A: 80, B: 146 })
  })

  it('sets the due date from payment terms', () => {
    expect(inv.dueAt).toBe('2026-01-31T00:00:00.000Z')
  })

  it('is overdue only when unpaid and past due', () => {
    expect(isOverdue(inv, new Date('2026-02-01'))).toBe(true)
    expect(isOverdue(inv, new Date('2026-01-15'))).toBe(false)
    expect(isOverdue({ ...inv, status: 'Paid' }, new Date('2026-02-01'))).toBe(false)
  })

  it('seed invoices only bill delivered shipments of that customer, once', () => {
    const byId = Object.fromEntries(seedShipments.map((s) => [s.id, s]))
    const billed = seedInvoices.flatMap((i) => i.shipmentIds)
    expect(new Set(billed).size).toBe(billed.length)
    for (const i of seedInvoices) for (const id of i.shipmentIds) {
      expect(byId[id].status).toBe('Delivered')
      expect(byId[id].customerId).toBe(i.customerId)
    }
  })
})
