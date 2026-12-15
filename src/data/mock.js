import { currentLocale } from '../i18n/locale.js'
// Deterministic seed data. Used as-is in demo mode and exported to supabase/seed.sql.
function rng(seed) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}
const r = rng(42)
const pick = (arr) => arr[Math.floor(r() * arr.length)]

export const STATUSES = ['Pending', 'Picked up', 'In transit', 'Out for delivery', 'Delivered', 'Delayed']
export const CITIES = ['Riyadh', 'Jeddah', 'Dammam', 'Dubai', 'Abu Dhabi', 'Doha', 'Kuwait City', 'Manama', 'Muscat', 'Cairo', 'Amman']
export const CUSTOMERS = ['Al Noor Trading', 'Desert Retail Co.', 'Gulf Pharma', 'Oasis Electronics', 'Najd Foods', 'Red Sea Apparel', 'Falcon Auto Parts', 'Palm Home']
export const CARRIERS = ['Own fleet', 'Aramex', 'SMSA', 'DHL Express']
export const MODES = ['Road', 'Air', 'Sea']

export const TODAY = new Date('2026-12-14T09:00:00')
const day = 86400000

export function timeline(status, created, origin, destination) {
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

export const seedShipments = Array.from({ length: 64 }, (_, i) => {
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
    vehicleId: null,
    events: timeline(status, created, origin, destination),
  }
}).sort((a, b) => b.createdAt.localeCompare(a.createdAt))


export const weeklyVolume = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => ({
  day: d,
  shipments: 120 + Math.round(r() * 90) - (i === 4 ? 60 : 0),
  delivered: 100 + Math.round(r() * 70) - (i === 4 ? 50 : 0),
}))

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(currentLocale(), { day: '2-digit', month: 'short' }) : '—'
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(currentLocale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

export const CITY_COORDS = {
  Riyadh: [24.71, 46.68], Jeddah: [21.49, 39.19], Dammam: [26.43, 50.1], Dubai: [25.2, 55.27],
  'Abu Dhabi': [24.45, 54.38], Doha: [25.29, 51.53], 'Kuwait City': [29.38, 47.99], Manama: [26.23, 50.59],
  Muscat: [23.59, 58.41], Cairo: [30.04, 31.24], Amman: [31.95, 35.93],
}

const DRIVER_NAMES = ['Khalid Al-Harbi', 'Omar Haddad', 'Yousef Nasser', 'Ali Mansour', 'Saeed Al-Qahtani', 'Hassan Farouk', 'Majed Al-Otaibi', 'Tariq Salem', 'Faisal Al-Dosari', 'Nabil Aziz']
export const seedDrivers = DRIVER_NAMES.map((name, i) => ({
  id: `DRV-${String(i + 1).padStart(3, '0')}`,
  name,
  phone: `+966 5${Math.floor(r() * 9)} ${String(Math.floor(r() * 9000000) + 1000000)}`,
  license: i % 3 === 0 ? 'Heavy' : 'Medium',
  rating: (4 + r()).toFixed(1),
}))

export const VEHICLE_TYPES = [
  { type: 'Box truck', capacityKg: 3500 },
  { type: 'Semi-trailer', capacityKg: 24000 },
  { type: 'Van', capacityKg: 1200 },
  { type: 'Reefer truck', capacityKg: 8000 },
]
export const VEHICLE_STATUSES = ['Available', 'On trip', 'Maintenance']
export const seedVehicles = Array.from({ length: 14 }, (_, i) => {
  const t = pick(VEHICLE_TYPES)
  return {
    id: `TRK-${String(101 + i)}`,
    plate: `${'ABDHJKLNRS'[i % 10]}${'TUVX'[i % 4]}${'EGKM'[i % 4]} ${1000 + Math.floor(r() * 8999)}`,
    ...t,
    base: pick(CITIES.slice(0, 9)),
    driverId: i < seedDrivers.length ? seedDrivers[i].id : null,
    status: i >= 12 ? 'Maintenance' : 'Available',
    odometerKm: Math.round(20000 + r() * 280000),
    nextServiceKm: 0,
  }
}).map((v) => ({ ...v, nextServiceKm: Math.ceil((v.odometerKm + 1000) / 15000) * 15000 }))

export const seedWarehouses = [
  { id: 'WH-RUH', name: 'Riyadh Central', city: 'Riyadh', capacityPallets: 4200, usedPallets: 3610, docks: 12, manager: 'Sultan Al-Mutairi' },
  { id: 'WH-JED', name: 'Jeddah Port DC', city: 'Jeddah', capacityPallets: 3600, usedPallets: 2290, docks: 10, manager: 'Rami Bakr' },
  { id: 'WH-DMM', name: 'Dammam East', city: 'Dammam', capacityPallets: 2800, usedPallets: 2650, docks: 8, manager: 'Ahmed Al-Shehri' },
  { id: 'WH-DXB', name: 'Dubai Jebel Ali', city: 'Dubai', capacityPallets: 5000, usedPallets: 3120, docks: 16, manager: 'Imran Qureshi' },
  { id: 'WH-DOH', name: 'Doha Logistics Park', city: 'Doha', capacityPallets: 1800, usedPallets: 940, docks: 6, manager: 'Jassim Al-Kuwari' },
]

const CONTACTS = ['Huda Al-Saleh', 'Waleed Ibrahim', 'Dr. Lina Karam', 'Sami Youssef', 'Abdullah Al-Rashid', 'Mona Fawzi', 'Kareem Odeh', 'Reem Al-Fahad']
const CUSTOMER_CITIES = ['Riyadh', 'Dubai', 'Jeddah', 'Doha', 'Riyadh', 'Jeddah', 'Dammam', 'Kuwait City']
export const seedCustomers = CUSTOMERS.map((name, i) => ({
  id: `CUS-${String(i + 1).padStart(3, '0')}`,
  name,
  contactName: CONTACTS[i],
  email: `ops@${name.toLowerCase().replace(/[^a-z]+/g, '')}.example`,
  phone: `+966 1${i} ${String(4000000 + i * 137731).slice(0, 7)}`,
  city: CUSTOMER_CITIES[i],
  paymentTermsDays: [30, 15, 45, 30, 15, 30, 60, 30][i],
  createdAt: new Date(TODAY.getTime() - (200 - i * 17) * day).toISOString(),
}))
const customerIdByName = Object.fromEntries(seedCustomers.map((c) => [c.name, c.id]))
seedShipments.forEach((s) => { s.customerId = customerIdByName[s.customer] })

// Price per shipment = base fee + per-kg rate, VAT on top.
export const VAT_RATE = 0.15
export const seedRateCard = [
  { mode: 'Road', baseFee: 45, perKg: 0.35 },
  { mode: 'Air', baseFee: 120, perKg: 2.6 },
  { mode: 'Sea', baseFee: 300, perKg: 0.12 },
]
export const shipmentCharge = (s, rates) => {
  const r = rates.find((x) => x.mode === s.mode) || { baseFee: 0, perKg: 0 }
  return Math.round((Number(r.baseFee) + Number(r.perKg) * Number(s.weightKg)) * 100) / 100
}
export const buildInvoice = ({ id, customer, shipments, rates, issuedAt }) => {
  const lineAmounts = Object.fromEntries(shipments.map((s) => [s.id, shipmentCharge(s, rates)]))
  const subtotal = Math.round(Object.values(lineAmounts).reduce((t, x) => t + x, 0) * 100) / 100
  const vat = Math.round(subtotal * VAT_RATE * 100) / 100
  return {
    id,
    customerId: customer.id,
    shipmentIds: shipments.map((s) => s.id),
    lineAmounts, // frozen at issue time so later rate changes don't alter the invoice
    issuedAt,
    dueAt: new Date(new Date(issuedAt).getTime() + customer.paymentTermsDays * day).toISOString(),
    status: 'Unpaid',
    paidAt: null,
    subtotal,
    vat,
    total: Math.round((subtotal + vat) * 100) / 100,
  }
}

// Invoice delivered shipments created more than a week ago, one invoice per customer.
export const seedInvoices = (() => {
  const cutoff = TODAY.getTime() - 7 * day
  const out = []
  seedCustomers.forEach((c, i) => {
    const list = seedShipments.filter((s) => s.customerId === c.id && s.status === 'Delivered' && new Date(s.createdAt).getTime() < cutoff)
    if (!list.length) return
    const issuedAt = new Date(TODAY.getTime() - (8 + i * 4) * day).toISOString()
    const inv = buildInvoice({ id: `INV-${2026100 + i + 1}`, customer: c, shipments: list, rates: seedRateCard, issuedAt })
    if (i % 3 === 0) { inv.status = 'Paid'; inv.paidAt = new Date(TODAY.getTime() - 2 * day).toISOString() }
    out.push(inv)
  })
  return out
})()

export const fmtMoney = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const isOverdue = (inv, now = new Date()) => inv.status === 'Unpaid' && new Date(inv.dueAt) < now

// Workspace (tenant) the demo data belongs to. In Supabase every row carries org_id.
export const DEMO_ORG_ID = '00000000-0000-4000-8000-000000000001'
export const seedOrganization = {
  id: DEMO_ORG_ID,
  name: 'Shipline Logistics',
  legalName: 'Shipline Logistics Co.',
  address: 'King Fahd Road, Riyadh 12271',
  city: 'Riyadh',
  country: 'Saudi Arabia',
  vatNumber: '310123456700003',
  email: 'billing@shipline.example',
  phone: '+966 11 000 0000',
}
