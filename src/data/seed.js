import {
  seedShipments, seedVehicles, seedDrivers, seedWarehouses, seedCustomers, seedInvoices, seedRateCard, seedOrganization, seedProducts, seedLocations, seedStock, seedReceipts, seedReceiptLines,
  seedOrders, seedOrderLines, seedPicks, SERVICE_RATE_DEFAULTS, seedStorageDays,
  seedMovements, seedCounts, seedCountLines, seedDistricts, seedDeliveries,
} from './mock.js'

// Demo-mode team. In Supabase these are rows in public.profiles.
export const seedMembers = [
  { id: 'demo-admin', email: 'admin@logix.demo', fullName: 'Operations Admin', role: 'admin', customerId: null },
  { id: 'demo-dispatch', email: 'dispatch@logix.demo', fullName: 'Lead Dispatcher', role: 'dispatcher', customerId: null },
  { id: 'demo-customer', email: 'customer@logix.demo', fullName: 'Dr. Lina Karam (Gulf Pharma)', role: 'customer', customerId: 'CUS-003' },
]

export function seedState() {
  // Put the first moving road shipments on trucks so the fleet isn't empty.
  const vehicles = seedVehicles.map((v) => ({ ...v }))
  const free = vehicles.filter((v) => v.status === 'Available')
  const shipments = seedShipments.map((s) => {
    if (['In transit', 'Out for delivery', 'Delayed'].includes(s.status) && s.mode === 'Road' && free.length) {
      const v = free.shift()
      v.status = 'On trip'
      return { ...s, vehicleId: v.id, carrier: 'Own fleet' }
    }
    return { ...s }
  })
  return {
    shipments, vehicles, drivers: seedDrivers, warehouses: seedWarehouses,
    customers: seedCustomers, invoices: seedInvoices, rateCard: seedRateCard,
    products: seedProducts, locations: seedLocations, stock: seedStock, receipts: seedReceipts, receiptLines: seedReceiptLines,
    orders: seedOrders, orderLines: seedOrderLines, picks: seedPicks,
    serviceRates: SERVICE_RATE_DEFAULTS, storageDays: seedStorageDays,
    movements: seedMovements, counts: seedCounts, countLines: seedCountLines,
    districts: seedDistricts, deliveries: seedDeliveries, whatsappMessages: [],
    organizations: [seedOrganization], members: seedMembers, invitations: [], auditLog: [],
  }
}
