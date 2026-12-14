// Deterministic mock data. In Phase 3 this module is replaced by a real API client.
function rng(seed) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}
const r = rng(42)
const pick = (arr) => arr[Math.floor(r() * arr.length)]

export const STATUSES = ['Pending', 'Picked up', 'In transit', 'Out for delivery', 'Delivered', 'Delayed']
const CITIES = ['Riyadh', 'Jeddah', 'Dammam', 'Dubai', 'Abu Dhabi', 'Doha', 'Kuwait City', 'Manama', 'Muscat', 'Cairo', 'Amman']
const CUSTOMERS = ['Al Noor Trading', 'Desert Retail Co.', 'Gulf Pharma', 'Oasis Electronics', 'Najd Foods', 'Red Sea Apparel', 'Falcon Auto Parts', 'Palm Home']
const CARRIERS = ['Own fleet', 'Aramex', 'SMSA', 'DHL Express']
const MODES = ['Road', 'Air', 'Sea']

const TODAY = new Date('2026-12-14T09:00:00')
const day = 86400000

function timeline(status, created, origin, destination) {
  const steps = [
    { label: 'Order created', location: origin },
    { label: 'Picked up', location: origin },
    { label: 'Departed hub', location: origin },
    { label: 'Arrived at destination hub', location: destination },
    { label: 'Out for delivery', location: destination },
    { label: 'Delivered', location: destination },
  ]
  const reached = { Pending: 1, 'Picked up': 2, 'In transit': 3, Delayed: 3, 'Out for delivery': 5, Delivered: 6 }[status]
  return steps.map((s, i) => ({
    ...s,
    done: i < reached,
    at: i < reached ? new Date(created.getTime() + i * day * 0.6).toISOString() : null,
  }))
}

export const shipments = Array.from({ length: 64 }, (_, i) => {
  const origin = pick(CITIES)
  let destination = pick(CITIES)
  while (destination === origin) destination = pick(CITIES)
  const status = pick(STATUSES.concat(['In transit', 'Delivered', 'Delivered']))
  const created = new Date(TODAY.getTime() - Math.floor(r() * 30) * day)
  const eta = new Date(created.getTime() + (2 + Math.floor(r() * 6)) * day)
  return {
    id: `SHP-${String(10240 + i * 7)}`,
    customer: pick(CUSTOMERS),
    origin,
    destination,
    status,
    carrier: pick(CARRIERS),
    mode: pick(MODES),
    weightKg: Math.round(20 + r() * 1800),
    pieces: 1 + Math.floor(r() * 40),
    valueUsd: Math.round(300 + r() * 24000),
    createdAt: created.toISOString(),
    eta: eta.toISOString(),
    events: timeline(status, created, origin, destination),
  }
}).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

export const getShipment = (id) => shipments.find((s) => s.id.toLowerCase() === id.trim().toLowerCase())

export const weeklyVolume = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => ({
  day: d,
  shipments: 120 + Math.round(r() * 90) - (i === 4 ? 60 : 0),
  delivered: 100 + Math.round(r() * 70) - (i === 4 ? 50 : 0),
}))

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—'
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
