import {
  seedShipments, seedVehicles, seedDrivers, seedWarehouses, seedCustomers, seedInvoices, seedRateCard,
} from './mock.js'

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
  }
}
