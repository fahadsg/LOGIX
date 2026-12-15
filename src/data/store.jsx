import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { loadAll, persist, resetDemo, seedState, diffStates } from './backend.js'
import { timeline, buildInvoice } from './mock.js'
import { useAuth } from './auth.jsx'
import { isDemo } from '../lib/supabase.js'
import { useT } from '../i18n/index.jsx'
import { translate } from '../i18n/locale.js'

const Ctx = createContext(null)

// Vehicle status follows its trips. Unchanged vehicles keep their identity so they aren't re-saved.
const syncVehicles = (shipments, vehicles) =>
  vehicles.map((v) => {
    if (v.status === 'Maintenance') return v
    const status = shipments.some((s) => s.vehicleId === v.id && s.status !== 'Delivered') ? 'On trip' : 'Available'
    return status === v.status ? v : { ...v, status }
  })

const nextNumber = (list, prefix) =>
  `${prefix}-${Math.max(0, ...list.map((x) => Number(String(x.id).split('-')[1]) || 0)) + 1}`

export function DataProvider({ children }) {
  const { t } = useT()
  const { user } = useAuth()
  // Data is tagged with the user it was loaded for, so a different user never sees it, even for a frame.
  const [loaded, setLoaded] = useState({ owner: null, data: null })
  const data = user && loaded.owner === user.id ? loaded.data : null
  const setData = useCallback((d) => setLoaded((l) => ({ ...l, data: d })), [])
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const dataRef = useRef(null)
  const userRef = useRef(user)
  useEffect(() => { userRef.current = user }, [user])
  const resetAll = useCallback(() => {
    resetDemo()
    const s = seedState()
    dataRef.current = s
    setLoaded({ owner: userRef.current?.id, data: s })
  }, [])

  useEffect(() => {
    if (!user || user.needsOnboarding) return // no company yet: nothing to load
    let live = true
    loadAll()
      .then((d) => { if (live) { dataRef.current = d; setError(null); setLoaded({ owner: user.id, data: d }) } })
      .catch((e) => live && setError(e.message))
    return () => { live = false }
  }, [user])

  // Apply a change locally right away, then save it. On failure, roll back and show the error.
  const commit = useCallback(async (fn) => {
    const prev = dataRef.current
    let next = fn(prev)
    if (!next || next === prev) return false
    // Activity log. In Supabase mode a database trigger stores the real entries; these show up immediately.
    const at = new Date().toISOString()
    const entries = diffStates(prev, next).map((e, i) => ({
      id: `local-${Date.now()}-${i}`, at, actorId: userRef.current?.id, actorName: userRef.current?.fullName, ...e,
    }))
    if (entries.length) next = { ...next, auditLog: [...entries, ...(prev.auditLog || [])].slice(0, 300) }
    dataRef.current = next
    setData(next)
    setSaving(true)
    try {
      await persist(prev, next)
      return true
    } catch (e) {
      dataRef.current = prev
      setData(prev)
      setError(`${translate('Could not save:')} ${e.message}`)
      return false
    } finally {
      setSaving(false)
    }
  }, [setData])

  const api = useMemo(() => {
    if (!data) return null
    // Customers only ever see their own records (RLS does the same on the server).
    const mine = (list, key = 'customerId') => (user?.role === 'customer' ? list.filter((x) => x[key] === user.customerId) : list)
    const shipments = mine(data.shipments)
    const isFree = (d, vehicleId, exceptShipmentId) =>
      !d.shipments.some((s) => s.vehicleId === vehicleId && s.id !== exceptShipmentId && s.status !== 'Delivered')
    const invoicedIds = new Set(data.invoices.flatMap((i) => i.shipmentIds))

    return {
      ...data,
      shipments,
      customers: mine(data.customers, 'id'),
      invoices: mine(data.invoices),
      members: user?.role === 'admin' ? data.members : data.members.filter((m) => m.id === user?.id),
      auditLog: user?.role === 'admin' ? data.auditLog : [],
      organization: data.organizations[0] || {},
      saving,
      error,
      clearError: () => setError(null),
      getShipment: (id) => shipments.find((s) => s.id.toLowerCase() === String(id).trim().toLowerCase()),
      isVehicleFree: (vehicleId, exceptShipmentId) => isFree(data, vehicleId, exceptShipmentId),
      uninvoiced: shipments.filter((s) => s.status === 'Delivered' && !invoicedIds.has(s.id)),

      async saveShipment(input) {
        // Demo: sequential ids. Supabase: other users' shipments may be invisible (RLS), so use a time-based id.
        const id = input.id || (isDemo ? nextNumber(data.shipments, 'SHP') : `SHP-${Math.floor(Date.now() / 1000) % 1e8}`)
        const ok = await commit((d) => {
          const prev = d.shipments.find((s) => s.id === id)
          const createdAt = prev?.createdAt || new Date().toISOString()
          const status = input.status || prev?.status || 'Pending'
          const customer = d.customers.find((c) => c.id === input.customerId)
          const keepEvents = prev && prev.status === status && prev.origin === input.origin && prev.destination === input.destination
          const rec = {
            ...prev, ...input, id, createdAt, status,
            customer: customer?.name || input.customer,
            vehicleId: input.vehicleId || null,
            events: keepEvents ? prev.events : timeline(status, new Date(createdAt), input.origin, input.destination),
          }
          const list = prev ? d.shipments.map((s) => (s.id === id ? rec : s)) : [rec, ...d.shipments]
          return { ...d, shipments: list, vehicles: syncVehicles(list, d.vehicles) }
        })
        return ok ? id : null
      },

      setStatus: (id, status) => commit((d) => {
        const list = d.shipments.map((s) =>
          s.id === id ? { ...s, status, events: timeline(status, new Date(s.createdAt), s.origin, s.destination) } : s)
        return { ...d, shipments: list, vehicles: syncVehicles(list, d.vehicles) }
      }),

      assignVehicle: (shipmentId, vehicleId) => commit((d) => {
        if (vehicleId && !isFree(d, vehicleId, shipmentId)) return d
        const list = d.shipments.map((s) =>
          s.id === shipmentId ? { ...s, vehicleId: vehicleId || null, carrier: vehicleId ? 'Own fleet' : s.carrier } : s)
        return { ...d, shipments: list, vehicles: syncVehicles(list, d.vehicles) }
      }),

      setVehicleMaintenance: (vehicleId, on) => commit((d) => {
        if (on && !isFree(d, vehicleId)) return d
        const vehicles = d.vehicles.map((v) => (v.id === vehicleId ? { ...v, status: on ? 'Maintenance' : 'Available' } : v))
        return { ...d, vehicles: syncVehicles(d.shipments, vehicles) }
      }),

      setVehicleDriver: (vehicleId, driverId) => commit((d) => ({
        ...d,
        vehicles: d.vehicles.map((v) => {
          if (v.id === vehicleId) return { ...v, driverId: driverId || null }
          if (driverId && v.driverId === driverId) return { ...v, driverId: null } // one truck per driver
          return v
        }),
      })),

      // Fleet & warehouses (admin). Ids are sequential per company: staff see every record, so no clashes.
      async saveVehicle(input) {
        const id = input.id || nextNumber(data.vehicles.length ? data.vehicles : [{ id: 'TRK-100' }], 'TRK')
        const ok = await commit((d) => {
          const prev = d.vehicles.find((v) => v.id === id)
          const rec = { status: 'Available', ...prev, ...input, id, driverId: input.driverId || null }
          let vehicles = prev ? d.vehicles.map((v) => (v.id === id ? rec : v)) : [...d.vehicles, rec]
          if (rec.driverId) vehicles = vehicles.map((v) => (v.id !== id && v.driverId === rec.driverId ? { ...v, driverId: null } : v))
          return { ...d, vehicles }
        })
        return ok ? id : null
      },
      // Not while the vehicle is on an open trip. Delivered shipments keep their history without the link.
      deleteVehicle: (id) => commit((d) => {
        if (!isFree(d, id)) return d
        return {
          ...d,
          vehicles: d.vehicles.filter((v) => v.id !== id),
          shipments: d.shipments.map((s) => (s.vehicleId === id ? { ...s, vehicleId: null } : s)),
        }
      }),
      async saveDriver(input) {
        const id = input.id || nextNumber(data.drivers, 'DRV').replace(/-(\d+)$/, (_, n) => `-${n.padStart(3, '0')}`)
        const ok = await commit((d) => {
          const prev = d.drivers.find((x) => x.id === id)
          const rec = { ...prev, ...input, id }
          return { ...d, drivers: prev ? d.drivers.map((x) => (x.id === id ? rec : x)) : [...d.drivers, rec] }
        })
        return ok ? id : null
      },
      deleteDriver: (id) => commit((d) => ({
        ...d,
        drivers: d.drivers.filter((x) => x.id !== id),
        vehicles: d.vehicles.map((v) => (v.driverId === id ? { ...v, driverId: null } : v)),
      })),
      async saveWarehouse(input) {
        const id = input.id || nextNumber(data.warehouses, 'WH').replace(/-(\d+)$/, (_, n) => `-${n.padStart(3, '0')}`)
        const ok = await commit((d) => {
          const prev = d.warehouses.find((w) => w.id === id)
          const rec = { ...prev, ...input, id }
          return { ...d, warehouses: prev ? d.warehouses.map((w) => (w.id === id ? rec : w)) : [...d.warehouses, rec] }
        })
        return ok ? id : null
      },
      deleteWarehouse: (id) => commit((d) => ({ ...d, warehouses: d.warehouses.filter((w) => w.id !== id) })),

      async saveCustomer(input) {
        const id = input.id || nextNumber(data.customers, 'CUS').replace(/-(\d+)$/, (_, n) => `-${n.padStart(3, '0')}`)
        const ok = await commit((d) => {
          const prev = d.customers.find((c) => c.id === id)
          const rec = { ...prev, ...input, id, createdAt: prev?.createdAt || new Date().toISOString() }
          const customers = prev ? d.customers.map((c) => (c.id === id ? rec : c)) : [...d.customers, rec]
          // keep the denormalized name on shipments in step
          const shipments = prev && prev.name !== rec.name
            ? d.shipments.map((s) => (s.customerId === id ? { ...s, customer: rec.name } : s))
            : d.shipments
          return { ...d, customers, shipments }
        })
        return ok ? id : null
      },

      // One invoice per customer for delivered shipments that haven't been billed.
      generateInvoices: () => commit((d) => {
        const billed = new Set(d.invoices.flatMap((i) => i.shipmentIds))
        const todo = d.shipments.filter((s) => s.status === 'Delivered' && !billed.has(s.id))
        if (!todo.length) return d
        const invoices = [...d.invoices]
        let n = Math.max(2026100, ...invoices.map((i) => Number(i.id.split('-')[1])))
        const issuedAt = new Date().toISOString()
        for (const c of d.customers) {
          const list = todo.filter((s) => s.customerId === c.id)
          if (list.length) invoices.push(buildInvoice({ id: `INV-${++n}`, customer: c, shipments: list, rates: d.rateCard, issuedAt }))
        }
        return { ...d, invoices }
      }),

      markInvoicePaid: (id, paid) => commit((d) => ({
        ...d,
        invoices: d.invoices.map((i) => (i.id === id ? { ...i, status: paid ? 'Paid' : 'Unpaid', paidAt: paid ? new Date().toISOString() : null } : i)),
      })),

      saveRates: (rates) => commit((d) => ({
        ...d,
        rateCard: d.rateCard.map((r) => {
          const n = rates.find((x) => x.mode === r.mode)
          return n && (n.baseFee !== r.baseFee || n.perKg !== r.perKg) ? { ...r, baseFee: n.baseFee, perKg: n.perKg } : r
        }),
      })),

      saveOrganization: (fields) => commit((d) => ({
        ...d, organizations: d.organizations.map((o, i) => (i === 0 ? { ...o, ...fields } : o)),
      })),

      // Keeps at least one admin, and an admin can't demote themselves.
      setMemberRole: (memberId, role, customerId = null) => commit((d) => {
        if (memberId === user?.id) return d
        const members = d.members.map((m) => (m.id === memberId ? { ...m, role, customerId: role === 'customer' ? customerId : null } : m))
        if (!members.some((m) => m.role === 'admin')) return d
        return { ...d, members }
      }),

      createInvitation: ({ email, role, customerId }) => commit((d) => {
        const e = email.trim().toLowerCase()
        if (d.invitations.some((i) => i.email === e) || d.members.some((m) => m.email?.toLowerCase() === e)) return d
        return { ...d, invitations: [...d.invitations, {
          id: crypto.randomUUID(), email: e, role, customerId: role === 'customer' ? customerId : null,
          createdAt: new Date().toISOString(),
        }] }
      }),

      revokeInvitation: (id) => commit((d) => ({ ...d, invitations: d.invitations.filter((i) => i.id !== id) })),

      reset: isDemo
        ? resetAll
        : null,
    }
  }, [data, user, saving, error, commit, resetAll])

  if (error && !data && !user?.needsOnboarding) {
    return <div className="grid h-full place-items-center p-6 text-center text-sm text-rose-700">{t("Could not load data:")} {error}</div>
  }
  if (user && !user.needsOnboarding && !data) {
    return <div className="grid h-full place-items-center text-sm text-slate-500">{t("Loading workspace…")}</div>
  }
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(Ctx)
