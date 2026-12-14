import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { seedShipments, seedVehicles, seedDrivers, seedWarehouses, timeline, TODAY } from './mock.js'

// Client-side store persisted to localStorage. Phase 3 swaps this for API calls
// behind the same hook interface, so pages don't change.
const KEY = 'logix:data:v2'
const Ctx = createContext(null)

function seed() {
  // Put the first in-transit / out-for-delivery shipments on trucks so the fleet isn't empty.
  const vehicles = seedVehicles.map((v) => ({ ...v }))
  const free = vehicles.filter((v) => v.status === 'Available')
  const shipments = seedShipments.map((s) => {
    if (['In transit', 'Out for delivery', 'Delayed'].includes(s.status) && s.mode === 'Road' && free.length) {
      const v = free.shift()
      v.status = 'On trip'
      return { ...s, vehicleId: v.id, carrier: 'Own fleet' }
    }
    return s
  })
  return { shipments, vehicles, drivers: seedDrivers, warehouses: seedWarehouses }
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore corrupt storage */ }
  return seed()
}

export function DataProvider({ children }) {
  const [data, setData] = useState(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data))
  }, [data])

  const api = useMemo(() => {
    const nextId = () => {
      const max = Math.max(...data.shipments.map((s) => Number(s.id.split('-')[1])))
      return `SHP-${max + 1}`
    }

    const freeVehicle = (state, vehicleId, exceptShipmentId) =>
      !state.shipments.some((s) => s.vehicleId === vehicleId && s.id !== exceptShipmentId && s.status !== 'Delivered')

    const syncVehicles = (shipments, vehicles) =>
      vehicles.map((v) => {
        if (v.status === 'Maintenance') return v
        const busy = shipments.some((s) => s.vehicleId === v.id && s.status !== 'Delivered')
        return { ...v, status: busy ? 'On trip' : 'Available' }
      })

    return {
      ...data,
      getShipment: (id) => data.shipments.find((s) => s.id.toLowerCase() === String(id).trim().toLowerCase()),

      saveShipment(input) {
        const isNew = !input.id
        const id = input.id || nextId()
        setData((d) => {
          const prev = d.shipments.find((s) => s.id === id)
          const createdAt = prev?.createdAt || TODAY.toISOString()
          const status = input.status || prev?.status || 'Pending'
          const rec = {
            ...prev,
            ...input,
            id,
            createdAt,
            status,
            vehicleId: input.vehicleId || null,
            events: prev && prev.status === status && prev.origin === input.origin && prev.destination === input.destination
              ? prev.events
              : timeline(status, new Date(createdAt), input.origin, input.destination),
          }
          const shipments = isNew ? [rec, ...d.shipments] : d.shipments.map((s) => (s.id === id ? rec : s))
          return { ...d, shipments, vehicles: syncVehicles(shipments, d.vehicles) }
        })
        return id
      },

      setStatus(id, status) {
        setData((d) => {
          const shipments = d.shipments.map((s) =>
            s.id === id ? { ...s, status, events: timeline(status, new Date(s.createdAt), s.origin, s.destination) } : s,
          )
          return { ...d, shipments, vehicles: syncVehicles(shipments, d.vehicles) }
        })
      },

      assignVehicle(shipmentId, vehicleId) {
        setData((d) => {
          if (vehicleId && !freeVehicle(d, vehicleId, shipmentId)) return d
          const shipments = d.shipments.map((s) =>
            s.id === shipmentId ? { ...s, vehicleId: vehicleId || null, carrier: vehicleId ? 'Own fleet' : s.carrier } : s,
          )
          return { ...d, shipments, vehicles: syncVehicles(shipments, d.vehicles) }
        })
      },

      setVehicleMaintenance(vehicleId, on) {
        setData((d) => {
          if (on && !freeVehicle(d, vehicleId)) return d
          const vehicles = d.vehicles.map((v) => (v.id === vehicleId ? { ...v, status: on ? 'Maintenance' : 'Available' } : v))
          return { ...d, vehicles: syncVehicles(d.shipments, vehicles) }
        })
      },

      setVehicleDriver(vehicleId, driverId) {
        setData((d) => ({
          ...d,
          vehicles: d.vehicles.map((v) => {
            if (v.id === vehicleId) return { ...v, driverId: driverId || null }
            if (driverId && v.driverId === driverId) return { ...v, driverId: null } // a driver drives one truck
            return v
          }),
        }))
      },

      isVehicleFree: (vehicleId, exceptShipmentId) => freeVehicle(data, vehicleId, exceptShipmentId),
      reset: () => setData(seed()),
    }
  }, [data])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(Ctx)
