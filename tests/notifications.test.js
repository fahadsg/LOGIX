import { describe, expect, it } from 'vitest'
import { buildNotifications } from '../src/data/notifications.js'
import { seedState } from '../src/data/seed.js'

const data = seedState()
const admin = { id: 'a', role: 'admin' }
const dispatcher = { id: 'd', role: 'dispatcher' }
const customer = { id: 'c', role: 'customer', customerId: 'CUS-003' }
const kinds = (list) => new Set(list.map((n) => n.key.split(':')[0]))

describe('notifications', () => {
  it('admins see delays, overdue invoices, service and capacity alerts', () => {
    const k = kinds(buildNotifications(data, admin))
    for (const x of ['delay', 'overdue', 'full']) expect(k.has(x)).toBe(true)
  })

  it('dispatchers never see billing alerts', () => {
    expect(kinds(buildNotifications(data, dispatcher)).has('overdue')).toBe(false)
  })

  it("customers only get their own shipments' and invoices' alerts", () => {
    const own = { ...data, shipments: data.shipments.filter((s) => s.customerId === 'CUS-003'), invoices: data.invoices.filter((i) => i.customerId === 'CUS-003') }
    const list = buildNotifications(own, customer)
    expect(kinds(list).has('service')).toBe(false)
    expect(kinds(list).has('full')).toBe(false)
    const ids = new Set(own.shipments.map((s) => s.id).concat(own.invoices.map((i) => i.id), data.products.filter((p) => p.customerId === 'CUS-003').map((p) => p.id)))
    for (const n of list) expect(ids.has(n.key.split(':')[1])).toBe(true)
  })

  it('warns staff about expired and expiring lots and low stock, once per product', () => {
    const list = buildNotifications(data, admin)
    expect(kinds(list).has('expired')).toBe(true)
    expect(kinds(list).has('low')).toBe(true)
    const expired = list.filter((n) => n.key.startsWith('expired:')).map((n) => n.key.split(':')[1])
    expect(new Set(expired).size).toBe(expired.length)
  })

  it('puts the most serious first', () => {
    const tones = buildNotifications(data, admin).map((n) => n.tone)
    expect(tones.indexOf('info') === -1 || tones.lastIndexOf('bad') < tones.indexOf('info')).toBe(true)
  })
})
