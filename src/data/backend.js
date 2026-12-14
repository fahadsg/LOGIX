import { supabase, isDemo } from '../lib/supabase.js'
import { seedState } from './seed.js'

export { seedState }

// state key → table name and primary key
export const TABLES = {
  shipments: { table: 'shipments', pk: 'id' },
  vehicles: { table: 'vehicles', pk: 'id' },
  drivers: { table: 'drivers', pk: 'id' },
  warehouses: { table: 'warehouses', pk: 'id' },
  customers: { table: 'customers', pk: 'id' },
  invoices: { table: 'invoices', pk: 'id' },
  rateCard: { table: 'rate_cards', pk: 'mode' },
}

const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const camel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
const NUMERIC = new Set(['weightKg', 'valueUsd', 'subtotal', 'vat', 'total', 'baseFee', 'perKg', 'rating'])
const mapKeys = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]))
export const toRow = (o) => mapKeys(o, snake)
export const fromRow = (o) => {
  const x = mapKeys(o, camel)
  for (const k of NUMERIC) if (x[k] != null) x[k] = Number(x[k]) // Postgres numeric arrives as string
  return x
}

const LOCAL_KEY = 'logix:data:v3'

export async function loadAll() {
  if (isDemo) {
    try {
      const raw = localStorage.getItem(LOCAL_KEY)
      if (raw) return JSON.parse(raw)
    } catch { /* corrupt storage: fall through to seed */ }
    return seedState()
  }
  // Row Level Security decides what each user gets back (see supabase/schema.sql).
  const entries = await Promise.all(
    Object.entries(TABLES).map(async ([key, { table }]) => {
      const { data, error } = await supabase.from(table).select('*')
      if (error) throw new Error(`${table}: ${error.message}`)
      return [key, data.map(fromRow)]
    }),
  )
  return Object.fromEntries(entries)
}

// Write only the records that changed between two states (compared by object identity).
export async function persist(prev, next) {
  if (isDemo) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
    return
  }
  const ops = []
  for (const [key, { table, pk }] of Object.entries(TABLES)) {
    if (prev[key] === next[key]) continue
    const before = new Map(prev[key].map((r) => [r[pk], r]))
    for (const row of next[key]) {
      const old = before.get(row[pk])
      if (old === row) continue
      ops.push(
        old
          ? supabase.from(table).update(toRow(row)).eq(snake(pk), row[pk])
          : supabase.from(table).insert(toRow(row)),
      )
    }
  }
  const results = await Promise.all(ops)
  const err = results.find((r) => r.error)?.error
  if (err) throw new Error(err.message)
}

export function resetDemo() {
  localStorage.removeItem(LOCAL_KEY)
}
