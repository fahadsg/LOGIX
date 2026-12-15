import { describe, it, expect } from 'vitest'
import { unbilledServices, dayBefore } from '../src/data/billing.js'
import { buildInvoice } from '../src/data/mock.js'

const base = () => ({
  products: [{ id: 'P1', customerId: 'C1', unitsPerPallet: 10 }],
  serviceRates: [{ code: 'storage', rate: 1 }, { code: 'inbound', rate: 5 }, { code: 'outbound', rate: 4 }],
  storageDays: [
    { id: '2026-12-01/C1', day: '2026-12-01', customerId: 'C1', pallets: 3 },
    { id: '2026-12-02/C1', day: '2026-12-02', customerId: 'C1', pallets: 4 },
    { id: '2026-12-03/C1', day: '2026-12-03', customerId: 'C1', pallets: 5 },
    { id: '2026-12-02/C2', day: '2026-12-02', customerId: 'C2', pallets: 9 },
  ],
  receipts: [{ id: 'R1', customerId: 'C1', status: 'Completed' }, { id: 'R2', customerId: 'C1', status: 'Receiving' }],
  receiptLines: [{ id: 'R1/1', receiptId: 'R1', productId: 'P1', receivedQty: 25, damagedQty: 2 }, { id: 'R2/1', receiptId: 'R2', productId: 'P1', receivedQty: 50, damagedQty: 0 }],
  orders: [{ id: 'O1', customerId: 'C1', status: 'Shipped' }, { id: 'O2', customerId: 'C1', status: 'Picking' }],
  orderLines: [{ id: 'O1/1', orderId: 'O1', productId: 'P1' }, { id: 'O2/1', orderId: 'O2', productId: 'P1' }],
  picks: [{ id: 'a', lineId: 'O1/1', pickedQty: 6 }, { id: 'b', lineId: 'O1/1', pickedQty: 6 }, { id: 'c', lineId: 'O2/1', pickedQty: 30 }],
  invoices: [],
})

describe('warehouse billing', () => {
  it('charges pallet-days up to the given day, and handling for completed receipts and shipped orders', () => {
    const s = unbilledServices(base(), 'C1', '2026-12-02')
    expect(s.lines).toEqual([
      { code: 'storage', quantity: 7, rate: 1, amount: 7, from: '2026-12-01', to: '2026-12-02' },
      { code: 'inbound', quantity: 3, rate: 5, amount: 15, refs: ['R1'] }, // 23 good units = 3 pallets
      { code: 'outbound', quantity: 2, rate: 4, amount: 8, refs: ['O1'] }, // 12 picked = 2 pallets
    ])
    expect(s).toMatchObject({ periodFrom: '2026-12-01', periodTo: '2026-12-02', amount: 30 })
  })

  it('does not bill the same days, receipts or orders twice', () => {
    const d = base()
    const s = unbilledServices(d, 'C1', '2026-12-02')
    d.invoices = [buildInvoice({ id: 'INV-1', customer: { id: 'C1', paymentTermsDays: 30 }, shipments: [], rates: [], issuedAt: '2026-12-03T10:00:00Z', services: s })]
    expect(d.invoices[0]).toMatchObject({ subtotal: 30, vat: 4.5, total: 34.5, periodTo: '2026-12-02' })
    const next = unbilledServices(d, 'C1', '2026-12-03')
    expect(next.lines).toEqual([{ code: 'storage', quantity: 5, rate: 1, amount: 5, from: '2026-12-03', to: '2026-12-03' }])
    expect(unbilledServices(d, 'C1', '2026-12-02').lines).toEqual([])
  })

  it('nothing to bill gives no period', () => {
    expect(unbilledServices(base(), 'C9', '2026-12-31')).toEqual({ periodFrom: null, periodTo: null, lines: [], amount: 0 })
    expect(dayBefore('2027-01-01')).toBe('2026-12-31')
  })
})
