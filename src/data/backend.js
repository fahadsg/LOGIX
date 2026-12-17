import { supabase, isDemo } from '../lib/supabase.js'
import { seedState } from './seed.js'

export { seedState }

// state key → table name and primary key
// state key → table name and primary key. Order matters: parents before children (saving follows it).
export const TABLES = {
  organizations: { table: 'organizations', pk: 'id' },
  members: { table: 'profiles', pk: 'id' },
  invitations: { table: 'invitations', pk: 'id' },
  customers: { table: 'customers', pk: 'id' },
  drivers: { table: 'drivers', pk: 'id' },
  vehicles: { table: 'vehicles', pk: 'id' },
  warehouses: { table: 'warehouses', pk: 'id' },
  products: { table: 'products', pk: 'id' },
  locations: { table: 'locations', pk: 'id' },
  shipments: { table: 'shipments', pk: 'id' },
  stock: { table: 'stock', pk: 'id' },
  receipts: { table: 'receipts', pk: 'id' },
  receiptLines: { table: 'receipt_lines', pk: 'id' },
  orders: { table: 'orders', pk: 'id' },
  orderLines: { table: 'order_lines', pk: 'id' },
  picks: { table: 'picks', pk: 'id' },
  counts: { table: 'counts', pk: 'id' },
  countLines: { table: 'count_lines', pk: 'id' },
  districts: { table: 'districts', pk: 'id' },
  deliveries: { table: 'deliveries', pk: 'id', order: 'created_at', limit: 5000 },
  // Written by the WhatsApp Edge Functions (service role), never by the client.
  whatsappMessages: { table: 'whatsapp_messages', pk: 'id', readOnly: true, order: 'created_at', limit: 3000 },
  invoices: { table: 'invoices', pk: 'id' },
  rateCard: { table: 'rate_cards', pk: 'mode' },
  serviceRates: { table: 'service_rates', pk: 'code' },
  // Recorded by a database function, never written by the client.
  storageDays: { table: 'storage_days', pk: 'id', readOnly: true, order: 'day', limit: 5000 },
  // Written by a database trigger in Supabase mode, never by the client.
  // Append-only ledger: the client only ever adds rows (newest first, a recent window is loaded).
  movements: { table: 'movements', pk: 'id', order: 'at', limit: 5000 },
  auditLog: { table: 'audit_log', pk: 'id', readOnly: true, order: 'at', limit: 300 },
}

// Tables whose changes appear in the activity log (and their human labels).
export const AUDITED = { shipments: 'shipment', vehicles: 'vehicle', drivers: 'driver', warehouses: 'warehouse', products: 'product', locations: 'location', stock: 'stock', receipts: 'receipt', orders: 'order', counts: 'count', customers: 'customer', invoices: 'invoice', rateCard: 'rate', serviceRates: 'rate', members: 'member', organizations: 'company', invitations: 'invitation' }
const SKIP_FIELDS = new Set(['events', 'orgId', 'updatedAt'])

// Field-level differences between two states, one entry per changed record.
export function diffStates(prev, next) {
  const out = []
  for (const [key, entity] of Object.entries(AUDITED)) {
    if (!prev[key] || prev[key] === next[key]) continue
    const pk = TABLES[key].pk
    const before = new Map(prev[key].map((r) => [r[pk], r]))
    for (const row of next[key]) {
      const old = before.get(row[pk])
      if (old === row) continue
      if (!old) { out.push({ entity, entityId: String(row[pk]), action: 'INSERT', changes: null }); continue }
      const changes = {}
      for (const k of new Set([...Object.keys(old), ...Object.keys(row)])) {
        if (SKIP_FIELDS.has(k)) continue
        if (JSON.stringify(old[k]) !== JSON.stringify(row[k])) changes[k] = [old[k] ?? null, row[k] ?? null]
      }
      if (Object.keys(changes).length) out.push({ entity, entityId: String(row[pk]), action: 'UPDATE', changes })
    }
    const kept = new Set(next[key].map((r) => r[pk]))
    for (const id of before.keys()) if (!kept.has(id)) out.push({ entity, entityId: String(id), action: 'DELETE', changes: null })
  }
  return out
}

const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const camel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
const NUMERIC = new Set(['weightKg', 'valueUsd', 'subtotal', 'vat', 'total', 'baseFee', 'perKg', 'rating', 'rate', 'lat', 'lng', 'locationLat', 'locationLng'])
const mapKeys = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]))
export const toRow = (o) => mapKeys(o, snake)
export const fromRow = (o) => {
  const x = mapKeys(o, camel)
  for (const k of NUMERIC) if (x[k] != null) x[k] = Number(x[k]) // Postgres numeric arrives as string
  if (x.changes && typeof x.changes === 'object') x.changes = mapKeys(x.changes, camel) // audit_log diffs
  if (typeof x.id === 'number') x.id = String(x.id)
  return x
}

export const LOCAL_KEY = 'logix:data:v6'

export async function loadAll() {
  if (isDemo) {
    try {
      const raw = localStorage.getItem(LOCAL_KEY)
      if (raw) return { ...seedState(), ...JSON.parse(raw) }
    } catch { /* corrupt storage: fall through to seed */ }
    return seedState()
  }
  // Row Level Security decides what each user gets back (see supabase/schema.sql).
  const entries = await Promise.all(
    Object.entries(TABLES).map(async ([key, { table, order, limit }]) => {
      let q = supabase.from(table).select('*')
      if (order) q = q.order(order, { ascending: false })
      if (limit) q = q.limit(limit)
      const { data, error } = await q
      if (error) throw new Error(`${table}: ${error.message}`)
      return [key, data.map(fromRow)]
    }),
  )
  return Object.fromEntries(entries)
}

// Reloads one table (e.g. deliveries, which customers update from their confirmation link).
export async function loadTable(key) {
  if (isDemo) {
    try { const raw = localStorage.getItem(LOCAL_KEY); if (raw) return JSON.parse(raw)[key] ?? null } catch { /* ignore */ }
    return null
  }
  const { table, order, limit } = TABLES[key]
  let q = supabase.from(table).select('*')
  if (order) q = q.order(order, { ascending: false })
  if (limit) q = q.limit(limit)
  const { data, error } = await q
  if (error) throw new Error(`${table}: ${error.message}`)
  return data.map(fromRow)
}

// Write only the records that changed between two states (compared by object identity).
export async function persist(prev, next) {
  if (isDemo) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
    return
  }
  // Inserts and updates parent tables first, then deletes children first, so foreign keys always hold.
  const writes = []
  const deletes = []
  for (const [key, { table, pk, readOnly }] of Object.entries(TABLES)) {
    if (readOnly || !prev[key] || prev[key] === next[key]) continue
    const before = new Map(prev[key].map((r) => [r[pk], r]))
    const w = []
    for (const row of next[key]) {
      const old = before.get(row[pk])
      if (old === row) continue
      w.push(() => (old
        ? supabase.from(table).update(toRow(row)).eq(snake(pk), row[pk])
        : supabase.from(table).insert(toRow(row))))
    }
    const kept = new Set(next[key].map((r) => r[pk]))
    const d = [...before.keys()].filter((id) => !kept.has(id)).map((id) => () => supabase.from(table).delete().eq(snake(pk), id))
    if (w.length) writes.push(w)
    if (d.length) deletes.unshift(d)
  }
  for (const group of [...writes, ...deletes]) {
    const results = await Promise.all(group.map((op) => op()))
    const err = results.find((r) => r.error)?.error
    if (err) throw new Error(err.message)
  }
}

// True when a Supabase error means the database is missing tables, columns or functions the app needs,
// i.e. an update file in supabase/migrations has not been run yet.
export const needsUpgrade = (msg) =>
  /schema cache|does not exist|could not find the (table|function)|could not find the '.*' column/i.test(String(msg || ''))

// Calls a database function (Supabase mode only).
export async function rpc(name, args) {
  const { error } = await supabase.rpc(name, args)
  if (error) throw new Error(error.message)
}

// Calls a Supabase Edge Function (Supabase mode only). Returns its JSON; throws with its error message.
export async function invokeFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let msg = error.message
    try { msg = (await error.context.json()).error || msg } catch { /* not JSON */ }
    if (/failed to send a request|not found|404/i.test(msg)) msg = 'The WhatsApp function is not deployed yet'
    throw new Error(msg)
  }
  return data
}

// Automatic WhatsApp sending (Edge Function whatsapp-send): is it set up on the server?
export async function whatsappStatus() {
  if (isDemo) return { configured: true, demo: true }
  try { return await invokeFunction('whatsapp-send', { action: 'status' }) } catch (e) { return { configured: false, error: e.message } }
}

export function resetDemo() {
  localStorage.removeItem(LOCAL_KEY)
}
