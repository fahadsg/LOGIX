import { currentLocale } from '../i18n/locale.js'
import { allocate, pickId, stockId } from './inventory.js'
import { VAT_RATE, invoiceTypeFor, partyOf, uuidFrom } from './zatca.js'
import { STANDARD_DISTRICTS, LASTMILE_CITIES } from './lastmile.js'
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
// A calendar day stored as YYYY-MM-DD (read at noon so no time zone shifts the day).
export const fmtDay = (d) => (d ? fmtDate(`${d}T12:00:00`) : '—')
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

// Workspace (tenant) the demo data belongs to. In Supabase every row carries org_id.
export const DEMO_ORG_ID = '00000000-0000-4000-8000-000000000001'
export const seedOrganization = {
  id: DEMO_ORG_ID,
  name: 'Shipline Logistics',
  legalName: 'Shipline Logistics Co.',
  address: 'King Fahd Road',
  buildingNumber: '7421',
  district: 'Al Olaya',
  city: 'Riyadh',
  postalCode: '12271',
  crNumber: '1010123456',
  currency: 'SAR',
  deliveryRetryMinutes: 120,
  deliveryShiftMinutes: 480,
  deliveryMaxAttempts: 2,
  deliveryStartTime: '08:00',
  whatsappAuto: false,
  whatsappSendTime: '18:00',
  whatsappReminderHours: 3,
  whatsappTemplate: 'delivery_confirm',
  whatsappLanguage: 'ar',
  country: 'Saudi Arabia',
  vatNumber: '310123456700003',
  email: 'billing@shipline.example',
  phone: '+966 11 000 0000',
}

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
  // Saudi customers with a VAT number get standard tax invoices, the rest simplified ones.
  vatNumber: ['300456789100003', '', '301234567800003', '', '302345678900003', '', '303456789000003', ''][i],
  address: ['Olaya Street', 'Sheikh Zayed Road', 'Tahlia Street', 'West Bay', 'Prince Sultan Road', 'Madinah Road', 'King Saud Street', 'Gulf Road'][i],
  buildingNumber: ['2211', '', '4410', '', '3306', '', '8120', ''][i],
  district: ['Al Malaz', '', 'Al Rawdah', '', 'Al Wurud', '', 'Al Faisaliyah', ''][i],
  postalCode: ['12611', '', '23434', '', '12253', '', '32241', ''][i],
  country: ['Saudi Arabia', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Saudi Arabia', 'Saudi Arabia', 'Saudi Arabia', 'Kuwait'][i],
  createdAt: new Date(TODAY.getTime() - (200 - i * 17) * day).toISOString(),
}))
const customerIdByName = Object.fromEntries(seedCustomers.map((c) => [c.name, c.id]))
seedShipments.forEach((s) => { s.customerId = customerIdByName[s.customer] })

// Price per shipment = base fee + per-kg rate, VAT on top.
export { VAT_RATE }
export const seedRateCard = [
  { mode: 'Road', baseFee: 45, perKg: 0.35 },
  { mode: 'Air', baseFee: 120, perKg: 2.6 },
  { mode: 'Sea', baseFee: 300, perKg: 0.12 },
]
export const shipmentCharge = (s, rates) => {
  const r = rates.find((x) => x.mode === s.mode) || { baseFee: 0, perKg: 0 }
  return Math.round((Number(r.baseFee) + Number(r.perKg) * Number(s.weightKg)) * 100) / 100
}
// services: warehouse charges from unbilledServices() (billing.js), optional.
// seller: the company profile; seller and buyer details are frozen on the invoice (ZATCA).
export const buildInvoice = ({ id, customer, shipments, rates, issuedAt, services, seller, icv, uuid, currency }) => {
  const lineAmounts = Object.fromEntries(shipments.map((s) => [s.id, shipmentCharge(s, rates)]))
  const serviceLines = services?.lines || []
  const subtotal = Math.round([...Object.values(lineAmounts), ...serviceLines.map((l) => l.amount)].reduce((t, x) => t + x, 0) * 100) / 100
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
    periodFrom: services?.periodFrom || null,
    periodTo: services?.periodTo || null,
    serviceLines,
    subtotal,
    vat,
    total: Math.round((subtotal + vat) * 100) / 100,
    kind: 'invoice',
    originalId: null,
    reason: null,
    invoiceType: invoiceTypeFor(customer),
    currency: currency || seller?.currency || 'SAR',
    uuid: uuid || uuidFrom(id),
    icv: icv ?? null,
    seller: partyOf(seller) || null,
    buyer: partyOf(customer),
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
    const inv = buildInvoice({ id: `INV-${2026100 + i + 1}`, customer: c, shipments: list, rates: seedRateCard, issuedAt, seller: seedOrganization, icv: out.length + 1 })
    if (i % 3 === 0) { inv.status = 'Paid'; inv.paidAt = new Date(TODAY.getTime() - 2 * day).toISOString() }
    out.push(inv)
  })
  return out
})()

// Currency of the workspace (set by the data store from the company profile).
let currency = 'SAR'
export const setCurrency = (c) => { currency = c || 'SAR' }
export const fmtMoney = (n, cur = currency) => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'SAR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0)
export const isOverdue = (inv, now = new Date()) => inv.status === 'Unpaid' && new Date(inv.dueAt) < now

// ───────── inventory (warehouse phase 1)
export const UNITS = ['Piece', 'Carton', 'Pallet']
// EAN-13 from 12 digits (adds the check digit).
function ean13(d12) {
  const sum = [...d12].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0)
  return d12 + ((10 - (sum % 10)) % 10)
}
export const seedProducts = [
  ['CUS-001', 'ANT-RICE-5', 'Basmati rice 5 kg', 'Carton', 60, 5.2],
  ['CUS-001', 'ANT-OIL-12', 'Sunflower oil 12×1 L', 'Carton', 80, 11],
  ['CUS-002', 'DRC-TWL-01', 'Bath towels, white', 'Carton', 50, 6],
  ['CUS-003', 'GPH-PCM-500', 'Paracetamol 500 mg', 'Carton', 120, 3.5],
  ['CUS-003', 'GPH-SYR-10', 'Syringes 10 ml', 'Carton', 100, 2.1],
  ['CUS-004', 'OEL-TV-55', '55" LED TV', 'Piece', 20, 18],
  ['CUS-004', 'OEL-PHN-A1', 'Smartphone A1', 'Carton', 200, 1.2],
  ['CUS-005', 'NJF-DATE-1K', 'Dates 1 kg', 'Carton', 90, 10],
  ['CUS-005', 'NJF-WTR-24', 'Water 24×330 ml', 'Carton', 70, 8.5],
  ['CUS-006', 'RSA-TSH-M', 'Cotton T-shirts', 'Carton', 60, 7],
  ['CUS-007', 'FAP-TYR-17', 'Tyres 17"', 'Piece', 24, 11],
  ['CUS-007', 'FAP-OIL-5W', 'Engine oil 5W-30 4×4 L', 'Carton', 72, 15],
].map(([customerId, sku, name, unit, unitsPerPallet, weightKg], i) => ({
  id: `PRD-${String(i + 1).padStart(3, '0')}`, customerId, sku, name, unit, unitsPerPallet, weightKg, createdAt: '2026-11-02T08:00:00.000Z',
  barcode: ean13(`629100${String(1001 + i * 37).padStart(6, '0')}`),
  // Medicines are kept by lot and expiry; a few products have reorder levels.
  trackLots: customerId === 'CUS-003',
  reorderLevel: { 'ANT-OIL-12': 32000, 'OEL-TV-55': 2000, 'FAP-OIL-5W': 500 }[sku] ?? null,
}))

// Riyadh and Doha track stock by location; the totals match their pallet counts above.
const LAYOUT = { 'WH-RUH': { zones: 'ABCD', bays: 10, capacity: 100 }, 'WH-DOH': { zones: 'AB', bays: 10, capacity: 90 } }
export const seedLocations = Object.entries(LAYOUT).flatMap(([warehouseId, { zones, bays, capacity }]) =>
  [...zones].flatMap((z) => Array.from({ length: bays }, (_, b) => {
    const code = `${z}-${String(b + 1).padStart(2, '0')}`
    return { id: `${warehouseId}/${code}`, warehouseId, code, capacityPallets: capacity }
  })))

export const seedStock = Object.keys(LAYOUT).flatMap((wid, wi) => {
  const locs = seedLocations.filter((l) => l.warehouseId === wid)
  const target = seedWarehouses.find((w) => w.id === wid).usedPallets
  // Deterministic spread of the pallet total over the locations, last two left empty.
  const used = locs.slice(0, -2)
  const weights = used.map((_, i) => 55 + ((i * 37 + wi * 11) % 41))
  const sum = weights.reduce((a, b) => a + b, 0)
  const pallets = weights.map((w, i) => Math.min(used[i].capacityPallets, Math.floor((w / sum) * target)))
  for (let i = 0, left = target - pallets.reduce((a, b) => a + b, 0); left > 0; i = (i + 1) % used.length)
    if (pallets[i] < used[i].capacityPallets) { pallets[i]++; left-- }
  return used.map((l, i) => {
    const p = seedProducts[(i * 5 + wi * 3) % seedProducts.length]
    // Lot-tracked goods: one lot per location, expiring from 10 days ago (expired) to a year out.
    const lot = p.trackLots ? `L26${String(10 + i).padStart(2, '0')}` : null
    const expiresOn = p.trackLots ? new Date(TODAY.getTime() + [-10, 20, 75, 190, 365][Math.floor(i / 3) % 5] * day).toISOString().slice(0, 10) : null
    return { id: stockId(p.id, l.id, lot), productId: p.id, locationId: l.id, lot, expiresOn, quantity: pallets[i] * p.unitsPerPallet, updatedAt: '2026-12-10T09:00:00.000Z' }
  })
})

// ───────── receiving (warehouse phase 2)
export const RECEIPT_STATUSES = ['Expected', 'Receiving', 'Completed', 'Cancelled']
const dateOnly = (offsetDays) => new Date(TODAY.getTime() + offsetDays * day).toISOString().slice(0, 10)
const inbound = seedShipments.find((s) => s.destination === 'Riyadh' && s.status !== 'Delivered' && seedProducts.some((p) => p.customerId === s.customerId))
const receiptSpec = [
  // id, customer, warehouse, status, expected (days from today), reference, lines [product, expected, received, damaged, location]
  ['RCV-001', 'CUS-001', 'WH-RUH', 'Completed', -6, 'PO-88213', [['PRD-001', 600, 600, 0, 'WH-RUH/A-01'], ['PRD-002', 400, 392, 8, 'WH-RUH/A-06']]],
  ['RCV-002', 'CUS-005', 'WH-DOH', 'Receiving', 0, 'NJF-DOH-0412', [['PRD-008', 450, 450, 0, 'WH-DOH/B-09'], ['PRD-009', 350, 0, 0, null]]],
  ['RCV-003', inbound?.customerId || 'CUS-003', 'WH-RUH', 'Expected', 1, 'ASN-3391',
    seedProducts.filter((p) => p.customerId === (inbound?.customerId || 'CUS-003')).map((p, i) => [p.id, 240 + i * 120, 0, 0, null])],
  ['RCV-004', 'CUS-007', 'WH-RUH', 'Expected', -2, 'FAP-7781', [['PRD-011', 192, 0, 0, null], ['PRD-012', 288, 0, 0, null]]],
]
export const seedReceipts = receiptSpec.map(([id, customerId, warehouseId, status, offset, reference]) => ({
  id, customerId, warehouseId, status, reference,
  shipmentId: id === 'RCV-003' ? inbound?.id || null : null,
  expectedAt: dateOnly(offset), notes: null,
  createdAt: new Date(TODAY.getTime() + (offset - 5) * day).toISOString(),
  completedAt: status === 'Completed' ? new Date(TODAY.getTime() + offset * day).toISOString() : null,
}))
export const seedReceiptLines = receiptSpec.flatMap(([rid, , , , , , lines]) =>
  lines.map(([productId, expectedQty, receivedQty, damagedQty, locationId], i) => ({
    id: `${rid}/${i + 1}`, receiptId: rid, productId, expectedQty, receivedQty, damagedQty, locationId,
  })))

// ───────── dispatch (warehouse phase 3)
export const ORDER_STATUSES = ['Open', 'Picking', 'Shipped', 'Cancelled']
const stockIn = (wid) => (pid) => seedStock.some((s) => s.productId === pid && s.locationId.startsWith(`${wid}/`))
const firstWith = (wid, n) => {
  // A customer with at least n products stocked in the warehouse, and those products.
  for (const c of seedCustomers) {
    const ps = seedProducts.filter((p) => p.customerId === c.id && stockIn(wid)(p.id))
    if (ps.length >= n) return { customerId: c.id, products: ps.slice(0, n) }
  }
  return null
}
const ruh = firstWith('WH-RUH', 2)
const doh = firstWith('WH-DOH', 1)
const shipped = seedShipments.find((s) => s.origin === 'Riyadh' && s.status === 'Delivered' && seedProducts.some((p) => p.customerId === s.customerId))
const orderSpec = [
  // id, customer, warehouse, status, destination, ship to, required (days), reference, lines [product, qty]
  ['ORD-001', ruh.customerId, 'WH-RUH', 'Picking', 'Jeddah', 'Main store, Al Rawdah St.', 0, 'SO-55120', ruh.products.map((p, i) => [p.id, p.unitsPerPallet * (2 + i)])],
  ['ORD-002', doh.customerId, 'WH-DOH', 'Open', 'Doha', 'West Bay branch', 1, 'SO-55131', doh.products.map((p) => [p.id, p.unitsPerPallet * 3])],
  ['ORD-003', shipped.customerId, 'WH-RUH', 'Shipped', shipped.destination, null, -4, 'SO-55087',
    [[seedProducts.find((p) => p.customerId === shipped.customerId).id, 40]]],
]
export const seedOrders = orderSpec.map(([id, customerId, warehouseId, status, destination, shipTo, offset, reference]) => ({
  id, customerId, warehouseId, status, destination, shipTo, reference, notes: null,
  requiredAt: status === 'Shipped' ? shipped.createdAt.slice(0, 10) : dateOnly(offset),
  shipmentId: status === 'Shipped' ? shipped.id : null,
  createdAt: new Date((status === 'Shipped' ? new Date(shipped.createdAt).getTime() : TODAY.getTime() + offset * day) - 3 * day).toISOString(),
  shippedAt: status === 'Shipped' ? shipped.createdAt : null,
}))
export const seedOrderLines = orderSpec.flatMap(([oid, , , , , , , , lines]) =>
  lines.map(([productId, quantity], i) => ({ id: `${oid}/${i + 1}`, orderId: oid, productId, quantity })))
// The order being picked already has its pick list.
const seedInv = { products: seedProducts, locations: seedLocations, stock: seedStock, orders: [], orderLines: [], picks: [] }
export const seedPicks = seedOrderLines.filter((l) => l.orderId === 'ORD-001').flatMap((l) =>
  allocate(seedInv, 'WH-RUH', l.productId, l.quantity).picks.map((p) => ({ id: pickId(l.id, p.locationId), lineId: l.id, ...p, pickedQty: 0 })))

// ───────── warehouse billing (warehouse phase 4)
export const SERVICE_RATE_DEFAULTS = [
  { code: 'storage', rate: 0.85 }, // per pallet per day
  { code: 'inbound', rate: 6 }, // per pallet received
  { code: 'outbound', rate: 6 }, // per pallet shipped
]
// 40 days of pallet history per customer, ending yesterday, around what they hold now.
export const seedStorageDays = (() => {
  const own = new Map(seedProducts.map((p) => [p.id, p]))
  const now = new Map()
  for (const st of seedStock) {
    const p = own.get(st.productId)
    now.set(p.customerId, (now.get(p.customerId) || 0) + Math.ceil(st.quantity / p.unitsPerPallet))
  }
  return [...now.entries()].flatMap(([customerId, pallets], ci) => Array.from({ length: 40 }, (_, i) => {
    const day = dateOnly(-40 + i)
    return { id: `${day}/${customerId}`, day, customerId, pallets: Math.round(pallets * (0.8 + 0.02 * ((i * 7 + ci * 3) % 10))) }
  }))
})()

// ───────── operations (warehouse phase 5)
// Movement history that adds up to today's stock: each row was received 30–60 days ago; most
// products shipped part of it since. TVs, tyres and towels haven't moved: they show as slow movers.
const SLOW = new Set(['OEL-TV-55', 'FAP-TYR-17', 'DRC-TWL-01'])
export const seedMovements = seedStock.flatMap((st, i) => {
  const p = seedProducts.find((x) => x.id === st.productId)
  const out = SLOW.has(p.sku) ? 0 : Math.round(st.quantity * (0.1 + (i % 4) * 0.05))
  const at = (d) => new Date(TODAY.getTime() - d * day + (i % 9) * 3600000).toISOString()
  const base = { productId: st.productId, locationId: st.locationId, lot: st.lot, actorId: null }
  return [
    { ...base, id: `MOV-S${i}-in`, at: at(30 + (i * 7) % 30), delta: st.quantity + out, reason: 'receipt', ref: null },
    ...(out ? [{ ...base, id: `MOV-S${i}-out`, at: at(1 + (i * 5) % 20), delta: -out, reason: 'shipment', ref: null }] : []),
  ]
}).sort((a, b) => b.at.localeCompare(a.at))

// An open cycle count of Doha zone A, half counted.
export const COUNT_STATUSES = ['Open', 'Completed', 'Cancelled']
const countStock = seedStock.filter((st) => st.locationId.startsWith('WH-DOH/A-')).sort((a, b) => a.locationId.localeCompare(b.locationId))
export const seedCounts = [{ id: 'CNT-001', warehouseId: 'WH-DOH', zone: 'A', status: 'Open', notes: null, createdAt: new Date(TODAY.getTime() - 3600000).toISOString(), completedAt: null }]
export const seedCountLines = countStock.map((st, i) => ({
  id: `CNT-001/${i + 1}`, countId: 'CNT-001', locationId: st.locationId, productId: st.productId, lot: st.lot, expectedQty: st.quantity,
  countedQty: i < countStock.length / 2 ? st.quantity - (i === 1 ? 6 : 0) : null,
}))

// ───────── last-mile delivery (Riyadh, Jeddah, Dammam)
export const seedDistricts = STANDARD_DISTRICTS.map((d) => ({ ...d }))
// How often nobody answers on the first visit, per district (drives the demo history).
const NO_ANSWER = { 'RUH-DQ': 0.35, 'RUH-QIRAWAN': 0.28, 'RUH-NARJIS': 0.22, 'JED-BALAD': 0.32, 'JED-OBHUR': 0.3, 'JED-SHATI': 0.2, 'DMM-RAKAH': 0.25 }
const STREETS = ['King Abdulaziz Rd', 'Prince Sultan St', 'Al Takhassusi St', 'Omar Bin Abdulaziz St', 'Al Imam Saud Rd', 'Tahlia St', 'Al Madinah Rd', 'King Fahd Rd']
const RECIPIENTS = ['Abdulrahman S.', 'Noura A.', 'Fahad M.', 'Sara K.', 'Mohammed T.', 'Hessa F.', 'Turki B.', 'Lama R.', 'Ibrahim Q.', 'Dana H.']
const lr = rng(7)
const lpick = (arr) => arr[Math.floor(lr() * arr.length)]
const stamp = (d, minutes) => {
  const x = new Date(`${d}T08:00:00`)
  return new Date(x.getTime() + minutes * 60000).toISOString()
}
const localDate = (offset) => {
  const x = new Date(TODAY.getTime() + offset * day)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
const parcel = (i, d, extra) => ({
  id: `DLV-${String(i).padStart(5, '0')}`,
  shipmentId: null,
  reference: `PCL-${String(70000 + i * 7)}`,
  customerId: lpick(['CUS-001', 'CUS-002', 'CUS-003', 'CUS-005', 'CUS-006', 'CUS-008']),
  city: d.city,
  districtId: d.id,
  address: `${1000 + Math.floor(lr() * 8999)} ${lpick(STREETS)}`,
  recipient: lpick(RECIPIENTS),
  phone: `+966 5${Math.floor(lr() * 9)} ${String(Math.floor(lr() * 9000000) + 1000000)}`,
  driverId: null, seq: null, nextAttemptAt: null, deliveredAt: null,
  confirmToken: null, confirmStatus: null, confirmSentAt: null, confirmedAt: null, timeWindow: null, locationLat: null, locationLng: null, customerNote: null,
  ...extra,
})
export const seedDeliveries = (() => {
  const out = []
  let n = 0
  // Three weeks of history: delivered (sometimes on a second visit), or moved to the next day.
  for (let off = -21; off <= -1; off++) {
    const dayStr = localDate(off)
    for (let k = 0; k < 24; k++) {
      const d = lpick(seedDistricts)
      const p = NO_ANSWER[d.id] ?? 0.08
      const attempts = []
      let t = 30 + Math.floor(lr() * 360)
      const driverId = seedDrivers[Math.floor(lr() * seedDrivers.length)].id
      while (attempts.length < 2) {
        const ok = lr() >= p
        attempts.push({ at: stamp(dayStr, t), result: ok ? 'delivered' : 'no_answer', driverId })
        if (ok) break
        t += 125 + Math.floor(lr() * 60)
      }
      const done = attempts.at(-1).result === 'delivered'
      if (!done) attempts.push({ at: stamp(localDate(off + 1), 40 + Math.floor(lr() * 200)), result: 'delivered', driverId })
      out.push(parcel(++n, d, { day: done ? dayStr : localDate(off + 1), status: 'Delivered', attempts, deliveredAt: attempts.at(-1).at, createdAt: stamp(localDate(off - 1), 0) }))
    }
  }
  // Open stops waiting to be planned: shipments arriving in the three cities and parcels from online shops.
  for (const s of seedShipments.filter((x) => LASTMILE_CITIES.includes(x.destination) && x.status === 'In transit')) {
    const d = lpick(seedDistricts.filter((x) => x.city === s.destination))
    out.push(parcel(++n, d, { shipmentId: s.id, reference: null, customerId: s.customerId, day: null, status: 'Pending', attempts: [], createdAt: TODAY.toISOString() }))
  }
  // Some customers already answered the WhatsApp confirmation (time window), some have not yet.
  const WINDOW_CYCLE = ['morning', 'afternoon', 'any', 'morning', 'afternoon']
  for (const [city, count] of [['Riyadh', 30], ['Jeddah', 14], ['Dammam', 10]]) {
    const list = seedDistricts.filter((x) => x.city === city)
    for (let k = 0; k < count; k++) {
      const i = ++n
      const sent = k < count / 2
      const confirmed = k < count / 3
      out.push(parcel(i, lpick(list), {
        day: null, status: 'Pending', attempts: [], createdAt: TODAY.toISOString(),
        ...(sent ? { confirmToken: `demo${uuidFrom(`DLV-${i}`).replace(/-/g, '')}`, confirmStatus: confirmed ? 'confirmed' : 'sent', confirmSentAt: TODAY.toISOString() } : {}),
        ...(confirmed ? { confirmedAt: TODAY.toISOString(), timeWindow: WINDOW_CYCLE[k % WINDOW_CYCLE.length] } : {}),
      }))
    }
  }
  return out
})()
