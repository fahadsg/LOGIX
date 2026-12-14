import { describe, expect, it, vi, beforeEach } from 'vitest'

// A fake Supabase client that records every write.
const calls = []
const fake = {
  from: (table) => ({
    insert: (row) => (calls.push(['insert', table, row]), Promise.resolve({ error: null })),
    update: (row) => ({ eq: (col, val) => (calls.push(['update', table, row, col, val]), Promise.resolve({ error: null })) }),
    delete: () => ({ eq: (col, val) => (calls.push(['delete', table, col, val]), Promise.resolve({ error: null })) }),
  }),
}
vi.mock('../src/lib/supabase.js', () => ({ supabase: fake, isDemo: false }))

const { persist, diffStates, toRow, fromRow, seedState } = await import('../src/data/backend.js')

beforeEach(() => { calls.length = 0 })

describe('row mapping', () => {
  it('converts camelCase to snake_case and back', () => {
    const row = toRow({ weightKg: 5, customerId: 'C', lineAmounts: { A: 1 } })
    expect(row).toEqual({ weight_kg: 5, customer_id: 'C', line_amounts: { A: 1 } })
    expect(fromRow({ weight_kg: '5.5', base_fee: '45' })).toEqual({ weightKg: 5.5, baseFee: 45 })
  })

  it('camel-cases audit diffs and string-ifies numeric ids', () => {
    expect(fromRow({ id: 7, changes: { per_kg: [1, 2] } })).toEqual({ id: '7', changes: { perKg: [1, 2] } })
  })
})

describe('persist', () => {
  const prev = seedState()

  it('writes nothing when nothing changed', async () => {
    await persist(prev, { ...prev })
    expect(calls).toEqual([])
  })

  it('updates only the changed row, by primary key', async () => {
    const s0 = prev.shipments[0]
    const next = { ...prev, shipments: prev.shipments.map((s) => (s === s0 ? { ...s, status: 'Delivered' } : s)) }
    await persist(prev, next)
    expect(calls).toHaveLength(1)
    expect(calls[0].slice(0, 2)).toEqual(['update', 'shipments'])
    expect(calls[0][2].status).toBe('Delivered')
    expect(calls[0].slice(3)).toEqual(['id', s0.id])
  })

  it('inserts new rows and deletes removed ones', async () => {
    const inv = { id: 'x1', email: 'a@b.c', role: 'dispatcher' }
    const withInv = { ...prev, invitations: [inv] }
    await persist(prev, withInv)
    await persist(withInv, { ...withInv, invitations: [] })
    expect(calls.map((c) => c.slice(0, 2))).toEqual([['insert', 'invitations'], ['delete', 'invitations']])
  })

  it('uses mode as the key for rate cards', async () => {
    const next = { ...prev, rateCard: prev.rateCard.map((r, i) => (i === 0 ? { ...r, perKg: 1 } : r)) }
    await persist(prev, next)
    expect(calls[0].slice(0, 2).concat(calls[0].slice(3))).toEqual(['update', 'rate_cards', 'mode', 'Road'])
  })

  it('never writes the activity log (the database trigger does)', async () => {
    await persist(prev, { ...prev, auditLog: [{ id: 'l1' }] })
    expect(calls).toEqual([])
  })

  it('throws when the server rejects a write', async () => {
    const bad = { from: () => ({ update: () => ({ eq: () => Promise.resolve({ error: { message: 'denied by RLS' } }) }) }) }
    const orig = fake.from
    fake.from = bad.from
    const next = { ...prev, vehicles: prev.vehicles.map((v, i) => (i === 0 ? { ...v, status: 'Maintenance' } : v)) }
    await expect(persist(prev, next)).rejects.toThrow('denied by RLS')
    fake.from = orig
  })
})

describe('activity diff', () => {
  const prev = seedState()

  it('records field-level changes and ignores the event timeline', () => {
    const s0 = prev.shipments[0]
    const next = { ...prev, shipments: prev.shipments.map((s) => (s === s0 ? { ...s, status: 'Delayed', events: [] } : s)) }
    expect(diffStates(prev, next)).toEqual([{ entity: 'shipment', entityId: s0.id, action: 'UPDATE', changes: { status: [s0.status, 'Delayed'] } }])
  })

  it('records inserts and deletes', () => {
    const next = { ...prev, customers: [...prev.customers.slice(1), { id: 'CUS-999', name: 'New' }] }
    const actions = diffStates(prev, next).map((e) => `${e.action} ${e.entityId}`)
    expect(actions).toContain('INSERT CUS-999')
    expect(actions).toContain(`DELETE ${prev.customers[0].id}`)
  })
})
