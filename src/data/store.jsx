import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { loadAll, loadTable, persist, resetDemo, seedState, diffStates, rpc, needsUpgrade, invokeFunction } from './backend.js'
import { dueForConfirm, sendBatch } from '../../supabase/functions/_shared/whatsapp.js'
import { stockId, locationId, goodQty, OPEN_RECEIPT, OPEN_ORDER, allocate, pickId, warehouseOf, customerPallets, todayStr } from './inventory.js'
import { unbilledServices, dayBefore } from './billing.js'
import { timeline, buildInvoice, setCurrency } from './mock.js'
import { activeInvoices, buildCreditNote, newUuid } from './zatca.js'
import { planDay, retrySlot, settingsOf, attemptsOn, localDay, nextDay, minutesAfterStart, OPEN_DELIVERY, STANDARD_DISTRICTS, newToken } from './lastmile.js'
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

// New stock list with the quantity at (product, location, lot) changed by fn(current). Zero removes the row.
// A new lot row takes expiresOn; an existing one keeps its expiry unless it had none.
function withQuantity(stock, productId, locId, fn, lot = null, expiresOn = null) {
  const id = stockId(productId, locId, lot)
  const prev = stock.find((s) => s.id === id)
  const quantity = Math.max(0, Math.round(fn(prev?.quantity || 0)))
  if (!quantity) return stock.filter((s) => s.id !== id)
  const rec = { ...prev, id, productId, locationId: locId, lot: lot || null, expiresOn: prev?.expiresOn || expiresOn || null, quantity, updatedAt: new Date().toISOString() }
  return prev ? stock.map((s) => (s.id === id ? rec : s)) : [...stock, rec]
}

// Movement ledger rows (newest first). In Supabase the database functions write their own.
let movementSeq = 0
const movement = (productId, locationId, lot, delta, reason, ref = null, actorId = null) => ({
  id: `MOV-${Date.now().toString(36)}-${(movementSeq++).toString(36)}`, at: new Date().toISOString(),
  productId, locationId, lot: lot || null, delta, reason, ref, actorId,
})

// Counted quantities for an open receipt; the receipt moves to 'Receiving'.
function applyCount(d, receiptId, edits) {
  const r = d.receipts.find((x) => x.id === receiptId)
  if (!r || !OPEN_RECEIPT.includes(r.status)) return d
  const byId = new Map(edits.map((e) => [e.id, e]))
  let changed = false
  const receiptLines = d.receiptLines.map((l) => {
    const e = byId.get(l.id)
    const lot = e?.lot?.trim() || null
    const expiresOn = e?.expiresOn || null
    if (!e || (e.receivedQty === l.receivedQty && e.damagedQty === l.damagedQty && (e.locationId || null) === l.locationId
      && lot === (l.lot || null) && expiresOn === (l.expiresOn || null))) return l
    changed = true
    return { ...l, receivedQty: e.receivedQty, damagedQty: e.damagedQty, locationId: e.locationId || null, lot, expiresOn }
  })
  if (!changed) return d
  return { ...d, receiptLines, receipts: r.status === 'Receiving' ? d.receipts : d.receipts.map((x) => (x.id === receiptId ? { ...x, status: 'Receiving' } : x)) }
}

// Picked quantities for an order being picked. edits: [{ id, pickedQty }]
function applyPicked(d, orderId, edits) {
  const o = d.orders.find((x) => x.id === orderId)
  if (!o || o.status !== 'Picking') return d
  const mine = new Set(d.orderLines.filter((l) => l.orderId === orderId).map((l) => l.id))
  const byId = new Map(edits.map((e) => [e.id, e]))
  let changed = false
  const picks = d.picks.map((p) => {
    const e = byId.get(p.id)
    if (!e || !mine.has(p.lineId)) return p
    const pickedQty = Math.max(0, Math.min(p.quantity, Math.round(Number(e.pickedQty) || 0)))
    if (pickedQty === p.pickedQty) return p
    changed = true
    return { ...p, pickedQty }
  })
  return changed ? { ...d, picks } : d
}

// Counted quantities for an open count, plus lines for goods found that weren't expected.
function applyCounted(d, countId, edits, added) {
  const c = (d.counts || []).find((x) => x.id === countId)
  if (!c || c.status !== 'Open') return d
  const byId = new Map(edits.map((e) => [e.id, e]))
  let changed = false
  const countLines = d.countLines.map((l) => {
    const e = byId.get(l.id)
    const v = e ? (e.countedQty === '' || e.countedQty == null ? null : Math.max(0, Math.round(Number(e.countedQty)))) : l.countedQty
    if (!e || v === l.countedQty) return l
    changed = true
    return { ...l, countedQty: v }
  })
  const mine = countLines.filter((l) => l.countId === countId)
  let n = Math.max(0, ...mine.map((l) => Number(l.id.split('/')[1]) || 0))
  const have = new Set(mine.map((l) => stockId(l.productId, l.locationId, l.lot)))
  for (const a of added) {
    const lot = a.lot?.trim() || null
    const key = stockId(a.productId, a.locationId, lot)
    if (have.has(key)) continue
    have.add(key)
    changed = true
    countLines.push({ id: `${countId}/${++n}`, countId, locationId: a.locationId, productId: a.productId, lot, expectedQty: 0, countedQty: Math.max(0, Math.round(Number(a.countedQty) || 0)) })
  }
  return changed ? { ...d, countLines } : d
}

// Next invoice counter value (ZATCA ICV): one sequence for invoices and credit notes.
const nextIcv = (invoices) => Math.max(0, ...invoices.map((i) => Number(i.icv) || 0)) + 1

const pad3 = (id) => id.replace(/-(\d+)$/, (_, n) => `-${n.padStart(3, '0')}`)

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

  // Apply a change locally right away, then save it (save defaults to writing the changed rows).
  // Returns true when saved, false on failure (rolled back, error shown), null when nothing changed.
  const commit = useCallback(async (fn, save = persist) => {
    const prev = dataRef.current
    let next = fn(prev)
    if (!next || next === prev) return null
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
      await save(prev, next)
      return true
    } catch (e) {
      dataRef.current = prev
      setData(prev)
      setError(`${translate('Could not save:')} ${needsUpgrade(e.message) ? `${translate('The database needs an update: run the latest files in supabase/migrations.')} ` : ''}${e.message}`)
      return false
    } finally {
      setSaving(false)
    }
  }, [setData])

  // Records today's pallets per customer for storage billing (keeps the day's peak). In Supabase a
  // database function does it (also nightly through pg_cron); here the result is mirrored locally.
  const snapshotFor = data && user && user.role !== 'customer' ? `${user.id}:${todayStr()}` : null
  const lastSnapshot = useRef(null)
  useEffect(() => {
    if (!snapshotFor || lastSnapshot.current === snapshotFor) return
    lastSnapshot.current = snapshotFor
    commit((d) => {
      const day = todayStr()
      const have = new Map((d.storageDays || []).filter((s) => s.day === day).map((s) => [s.customerId, s]))
      const rows = d.customers.map((c) => ({ id: `${day}/${c.id}`, day, customerId: c.id, pallets: customerPallets(d, c.id) }))
        .filter((r) => r.pallets > 0 && r.pallets > (have.get(r.customerId)?.pallets ?? 0))
      if (!rows.length) return d
      const ids = new Set(rows.map((r) => r.id))
      return { ...d, storageDays: [...(d.storageDays || []).filter((s) => !ids.has(s.id)), ...rows] }
    }, isDemo ? persist : () => rpc('record_storage_day'))
  }, [snapshotFor, commit])

  const api = useMemo(() => {
    if (!data) return null
    // Customers only ever see their own records (RLS does the same on the server).
    const mine = (list, key = 'customerId') => (user?.role === 'customer' ? list.filter((x) => x[key] === user.customerId) : list)
    const shipments = mine(data.shipments)
    const isFree = (d, vehicleId, exceptShipmentId) =>
      !d.shipments.some((s) => s.vehicleId === vehicleId && s.id !== exceptShipmentId && s.status !== 'Delivered')
    const ownProducts = new Set(mine(data.products || []).map((p) => p.id))
    const ownReceipts = new Set(mine(data.receipts || []).map((r) => r.id))
    const ownOrders = new Set(mine(data.orders || []).map((o) => o.id))
    const isCustomer = user?.role === 'customer'
    // Customers see the warehouses that hold their goods, orders or receipts (as RLS does).
    const ownWarehouses = new Set([
      ...(data.stock || []).filter((s) => ownProducts.has(s.productId)).map((s) => warehouseOf(s.locationId)),
      ...mine(data.orders || []).map((o) => o.warehouseId), ...mine(data.receipts || []).map((r) => r.warehouseId),
    ])
    setCurrency(data.organizations[0]?.currency) // amounts are shown in the workspace currency
    const billUntil = dayBefore(todayStr())
    const billable = isCustomer ? [] : data.customers.map((c) => {
      const billedShipments = new Set(activeInvoices(data.invoices).flatMap((i) => i.shipmentIds))
      const list = data.shipments.filter((s) => s.customerId === c.id && s.status === 'Delivered' && !billedShipments.has(s.id))
      return { customer: c, shipments: list, services: unbilledServices(data, c.id, billUntil) }
    }).filter((b) => b.shipments.length || b.services.lines.length)
    const invoicedIds = new Set(activeInvoices(data.invoices).flatMap((i) => i.shipmentIds))

    const refreshDeliveries = async () => {
      try {
        const [rows, messages] = await Promise.all([loadTable('deliveries'), loadTable('whatsappMessages')])
        if (!rows) return
        const next = { ...dataRef.current, deliveries: rows, whatsappMessages: messages || dataRef.current.whatsappMessages || [] }
        dataRef.current = next
        setData(next)
      } catch (e) { setError(e.message) }
    }
    return {
      ...data,
      shipments,
      customers: mine(data.customers, 'id'),
      invoices: mine(data.invoices),
      members: user?.role === 'admin' ? data.members : data.members.filter((m) => m.id === user?.id),
      auditLog: user?.role === 'admin' ? data.auditLog : [],
      organization: data.organizations[0] || {},
      // Inventory: customers see only their own products and stock (as RLS does); locations are staff-only.
      products: mine(data.products || []),
      stock: user?.role === 'customer' ? (data.stock || []).filter((s) => ownProducts.has(s.productId)) : data.stock || [],
      locations: user?.role === 'customer' ? [] : data.locations || [],
      receipts: mine(data.receipts || []),
      receiptLines: user?.role === 'customer' ? (data.receiptLines || []).filter((l) => ownReceipts.has(l.receiptId)) : data.receiptLines || [],
      orders: mine(data.orders || []),
      orderLines: user?.role === 'customer' ? (data.orderLines || []).filter((l) => ownOrders.has(l.orderId)) : data.orderLines || [],
      picks: user?.role === 'customer' ? [] : data.picks || [],
      movements: isCustomer ? (data.movements || []).filter((m) => ownProducts.has(m.productId)) : data.movements || [],
      counts: isCustomer ? [] : data.counts || [],
      countLines: isCustomer ? [] : data.countLines || [],
      warehouses: isCustomer ? data.warehouses.filter((w) => ownWarehouses.has(w.id)) : data.warehouses,
      serviceRates: isCustomer ? [] : data.serviceRates || [],
      storageDays: mine(data.storageDays || []),
      districts: data.districts || [],
      deliveries: mine(data.deliveries || []),
      whatsappMessages: isCustomer ? [] : data.whatsappMessages || [],
      billable,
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
        return ok === false ? null : id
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
        return ok === false ? null : id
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
        return ok === false ? null : id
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
        return ok === false ? null : id
      },
      // Not while it holds stock. Its empty storage locations go with it (the database cascades the same way).
      deleteWarehouse: (id) => commit((d) => {
        const locs = new Set(d.locations.filter((l) => l.warehouseId === id).map((l) => l.id))
        if (d.stock.some((s) => locs.has(s.locationId)) || d.receipts.some((r) => r.warehouseId === id) || d.orders.some((o) => o.warehouseId === id)) return d
        return { ...d, warehouses: d.warehouses.filter((w) => w.id !== id), locations: d.locations.filter((l) => !locs.has(l.id)) }
      }),

      // ── inventory
      async saveProduct(input) {
        const id = input.id || nextNumber(data.products, 'PRD').replace(/-(\d+)$/, (_, n) => `-${n.padStart(3, '0')}`)
        const ok = await commit((d) => {
          const prev = d.products.find((p) => p.id === id)
          const rec = { ...prev, ...input, id, createdAt: prev?.createdAt || new Date().toISOString() }
          return { ...d, products: prev ? d.products.map((p) => (p.id === id ? rec : p)) : [...d.products, rec] }
        })
        return ok === false ? null : id
      },
      deleteProduct: (id) => commit((d) => (d.stock.some((s) => s.productId === id) || d.receiptLines.some((l) => l.productId === id) || d.orderLines.some((l) => l.productId === id)
        ? d : { ...d, products: d.products.filter((p) => p.id !== id) })),
      // Adds the codes that don't exist yet in that warehouse; returns how many were added.
      async addLocations(warehouseId, codes, capacityPallets) {
        const have = new Set(data.locations.map((l) => l.id))
        const rows = [...new Set(codes)].map((code) => ({ id: locationId(warehouseId, code), warehouseId, code, capacityPallets }))
          .filter((l) => !have.has(l.id))
        if (!rows.length) return 0
        return (await commit((d) => ({ ...d, locations: [...d.locations, ...rows] }))) ? rows.length : null
      },
      updateLocation: (id, capacityPallets) => commit((d) => ({
        ...d, locations: d.locations.map((l) => (l.id === id ? { ...l, capacityPallets } : l)),
      })),
      deleteLocation: (id) => commit((d) => (d.stock.some((s) => s.locationId === id) || d.picks.some((p) => p.locationId === id) || (d.countLines || []).some((l) => l.locationId === id) ? d : { ...d, locations: d.locations.filter((l) => l.id !== id) })),
      // Sets the quantity of a product at a location (0 removes the row).
      // Sets the quantity of a product (lot) at a location; the difference is an 'adjust' movement.
      setStock: (productId, locId, quantity, lot = null, expiresOn = null) => commit((d) => {
        const have = d.stock.find((s) => s.id === stockId(productId, locId, lot))?.quantity || 0
        if (have === quantity) return d
        return {
          ...d, stock: withQuantity(d.stock, productId, locId, () => quantity, lot, expiresOn),
          movements: [movement(productId, locId, lot, quantity - have, 'adjust', null, user?.id), ...(d.movements || [])],
        }
      }),
      moveStock: (productId, fromLoc, toLoc, quantity, lot = null) => commit((d) => {
        const from = d.stock.find((s) => s.id === stockId(productId, fromLoc, lot))
        if (fromLoc === toLoc || !(quantity > 0) || quantity > (from?.quantity || 0)) return d
        const out = withQuantity(d.stock, productId, fromLoc, (q) => q - quantity, lot)
        return {
          ...d, stock: withQuantity(out, productId, toLoc, (q) => q + quantity, lot, from.expiresOn),
          movements: [movement(productId, toLoc, lot, quantity, 'move', null, user?.id), movement(productId, fromLoc, lot, -quantity, 'move', null, user?.id), ...(d.movements || [])],
        }
      }),

      // ── receiving
      // Creates or edits an open receipt. lines: [{ id?, productId, expectedQty }]; missing lines are removed.
      async saveReceipt(input, lines) {
        const id = input.id || nextNumber(data.receipts, 'RCV').replace(/-(\d+)$/, (_, n) => `-${n.padStart(3, '0')}`)
        const ok = await commit((d) => {
          const prev = d.receipts.find((r) => r.id === id)
          if (prev && !OPEN_RECEIPT.includes(prev.status)) return d
          const rec = { status: 'Expected', notes: null, completedAt: null, shipmentId: null, ...prev, ...input, id, createdAt: prev?.createdAt || new Date().toISOString() }
          const old = new Map(d.receiptLines.filter((l) => l.receiptId === id).map((l) => [l.id, l]))
          let n = Math.max(0, ...[...old.keys()].map((k) => Number(k.split('/')[1]) || 0))
          const mineLines = lines.map((l) => {
            const was = old.get(l.id)
            if (was && was.productId === l.productId && was.expectedQty === l.expectedQty) return was
            return was ? { ...was, productId: l.productId, expectedQty: l.expectedQty }
              : { id: `${id}/${++n}`, receiptId: id, productId: l.productId, expectedQty: l.expectedQty, receivedQty: 0, damagedQty: 0, locationId: null }
          })
          return {
            ...d,
            receipts: prev ? d.receipts.map((r) => (r.id === id ? rec : r)) : [rec, ...d.receipts],
            receiptLines: [...d.receiptLines.filter((l) => l.receiptId !== id), ...mineLines],
          }
        })
        return ok === false ? null : id
      },
      // Saves counted quantities and put-away locations. edits: [{ id, receivedQty, damagedQty, locationId }]
      saveCount: (receiptId, edits) => commit((d) => applyCount(d, receiptId, edits)),
      // Saves the count, then puts good quantities into stock and closes the receipt (one database transaction).
      async completeReceipt(receiptId, edits) {
        if ((await commit((d) => applyCount(d, receiptId, edits))) === false) return false
        const save = isDemo ? persist : async (prev, next) => {
          await rpc('complete_receipt', { receipt: receiptId })
          await persist({ shipments: prev.shipments, vehicles: prev.vehicles }, { shipments: next.shipments, vehicles: next.vehicles })
        }
        return commit((d) => {
          const r = d.receipts.find((x) => x.id === receiptId)
          if (!r || !OPEN_RECEIPT.includes(r.status)) return d
          const lines = d.receiptLines.filter((l) => l.receiptId === receiptId)
          const inWarehouse = new Set(d.locations.filter((l) => l.warehouseId === r.warehouseId).map((l) => l.id))
          if (lines.some((l) => goodQty(l) > 0 && !inWarehouse.has(l.locationId))) return d
          const tracked = new Set(d.products.filter((p) => p.trackLots).map((p) => p.id))
          if (lines.some((l) => goodQty(l) > 0 && tracked.has(l.productId) && !l.lot)) return d
          let stock = d.stock
          const moves = []
          for (const l of lines) {
            if (goodQty(l) <= 0) continue
            stock = withQuantity(stock, l.productId, l.locationId, (q) => q + goodQty(l), l.lot, l.expiresOn)
            moves.push(movement(l.productId, l.locationId, l.lot, goodQty(l), 'receipt', receiptId, user?.id))
          }
          let shipments = d.shipments
          const s = r.shipmentId && d.shipments.find((x) => x.id === r.shipmentId)
          if (s && s.status !== 'Delivered')
            shipments = d.shipments.map((x) => (x.id === s.id ? { ...x, status: 'Delivered', events: timeline('Delivered', new Date(x.createdAt), x.origin, x.destination) } : x))
          return {
            ...d, stock, shipments, vehicles: syncVehicles(shipments, d.vehicles), movements: [...moves, ...(d.movements || [])],
            receipts: d.receipts.map((x) => (x.id === receiptId ? { ...x, status: 'Completed', completedAt: new Date().toISOString() } : x)),
          }
        }, save)
      },
      cancelReceipt: (id) => commit((d) => ({
        ...d, receipts: d.receipts.map((r) => (r.id === id && OPEN_RECEIPT.includes(r.status) ? { ...r, status: 'Cancelled' } : r)),
      })),

      // ── cycle counts
      // Starts a count of a warehouse (or of the locations whose code starts with zone): one line per stock row.
      async createCount(warehouseId, zone) {
        const id = pad3(nextNumber(data.counts || [], 'CNT'))
        const z = (zone || '').trim().toUpperCase()
        const ok = await commit((d) => {
          const locs = new Set(d.locations.filter((l) => l.warehouseId === warehouseId && (!z || l.code.toUpperCase().startsWith(z))).map((l) => l.id))
          if (!locs.size) return d
          const lines = d.stock.filter((st) => locs.has(st.locationId)).sort((a, b) => a.locationId.localeCompare(b.locationId) || a.productId.localeCompare(b.productId))
            .map((st, i) => ({ id: `${id}/${i + 1}`, countId: id, locationId: st.locationId, productId: st.productId, lot: st.lot || null, expectedQty: st.quantity, countedQty: null }))
          return {
            ...d,
            counts: [{ id, warehouseId, zone: z || null, status: 'Open', notes: null, createdAt: new Date().toISOString(), completedAt: null }, ...(d.counts || [])],
            countLines: [...(d.countLines || []), ...lines],
          }
        })
        return ok ? id : null
      },
      // edits: [{ id, countedQty (number or null) }]; added: goods found that weren't expected [{ locationId, productId, lot, countedQty }].
      saveCountLines: (countId, edits, added = []) => commit((d) => applyCounted(d, countId, edits, added)),
      // Saves the counts, then sets stock to the counted quantities (one database transaction).
      async completeCount(countId, edits, added = []) {
        if ((await commit((d) => applyCounted(d, countId, edits, added))) === false) return false
        const save = isDemo ? persist : () => rpc('complete_count', { p_count: countId })
        return commit((d) => {
          const c = d.counts.find((x) => x.id === countId)
          if (!c || c.status !== 'Open') return d
          const lines = d.countLines.filter((l) => l.countId === countId)
          if (lines.some((l) => l.countedQty == null)) return d
          let stock = d.stock
          const moves = []
          for (const l of lines) {
            const have = stock.find((st) => st.id === stockId(l.productId, l.locationId, l.lot))?.quantity || 0
            if (have === l.countedQty) continue
            stock = withQuantity(stock, l.productId, l.locationId, () => l.countedQty, l.lot)
            moves.push(movement(l.productId, l.locationId, l.lot, l.countedQty - have, 'count', countId, user?.id))
          }
          return {
            ...d, stock, movements: [...moves, ...(d.movements || [])],
            counts: d.counts.map((x) => (x.id === countId ? { ...x, status: 'Completed', completedAt: new Date().toISOString() } : x)),
          }
        }, save)
      },
      cancelCount: (countId) => commit((d) => ({
        ...d, counts: d.counts.map((c) => (c.id === countId && c.status === 'Open' ? { ...c, status: 'Cancelled' } : c)),
      })),

      // ── dispatch
      // Creates or edits an open order. lines: [{ id?, productId, quantity }]; missing lines are removed.
      async saveOrder(input, lines) {
        // Customers can't see other customers' orders (RLS), so in Supabase they get a time-based id.
        const id = input.id || (isDemo || !isCustomer ? pad3(nextNumber(data.orders, 'ORD')) : `ORD-${Math.floor(Date.now() / 1000) % 1e8}`)
        if (isCustomer) input = { ...input, customerId: user.customerId }
        const ok = await commit((d) => {
          const prev = d.orders.find((o) => o.id === id)
          if (prev && prev.status !== 'Open') return d
          const rec = { status: 'Open', notes: null, shipTo: null, reference: null, requiredAt: null, shipmentId: null, shippedAt: null, ...prev, ...input, id, createdAt: prev?.createdAt || new Date().toISOString() }
          const old = new Map(d.orderLines.filter((l) => l.orderId === id).map((l) => [l.id, l]))
          let n = Math.max(0, ...[...old.keys()].map((k) => Number(k.split('/')[1]) || 0))
          const mineLines = lines.map((l) => {
            const was = old.get(l.id)
            if (was && was.productId === l.productId && was.quantity === l.quantity) return was
            return was ? { ...was, productId: l.productId, quantity: l.quantity } : { id: `${id}/${++n}`, orderId: id, productId: l.productId, quantity: l.quantity }
          })
          return {
            ...d,
            orders: prev ? d.orders.map((o) => (o.id === id ? rec : o)) : [rec, ...d.orders],
            orderLines: [...d.orderLines.filter((l) => l.orderId !== id), ...mineLines],
          }
        })
        return ok === false ? null : id
      },
      // Reserves stock: builds the pick list from what isn't reserved by other pick lists.
      // Lines without enough stock get what there is; the order shows them as short.
      startPicking: (orderId) => commit((d) => {
        const o = d.orders.find((x) => x.id === orderId)
        if (!o || o.status !== 'Open') return d
        const lines = d.orderLines.filter((l) => l.orderId === orderId)
        const picks = lines.flatMap((l) => allocate(d, o.warehouseId, l.productId, l.quantity, orderId).picks
          .map((p) => ({ id: pickId(l.id, p.locationId, p.lot), lineId: l.id, locationId: p.locationId, lot: p.lot, quantity: p.quantity, pickedQty: 0 })))
        if (!picks.length) return d
        const mine = new Set(lines.map((l) => l.id))
        return {
          ...d,
          picks: [...d.picks.filter((p) => !mine.has(p.lineId)), ...picks],
          orders: d.orders.map((x) => (x.id === orderId ? { ...x, status: 'Picking' } : x)),
        }
      }),
      // Drops the pick list and frees the reserved stock.
      releasePicking: (orderId) => commit((d) => {
        const o = d.orders.find((x) => x.id === orderId)
        if (!o || o.status !== 'Picking') return d
        const mine = new Set(d.orderLines.filter((l) => l.orderId === orderId).map((l) => l.id))
        return { ...d, picks: d.picks.filter((p) => !mine.has(p.lineId)), orders: d.orders.map((x) => (x.id === orderId ? { ...x, status: 'Open' } : x)) }
      }),
      savePicked: (orderId, edits) => commit((d) => applyPicked(d, orderId, edits)),
      // Saves the picked quantities, then takes them out of stock and creates the outbound shipment
      // (one database transaction). Returns the shipment id, or null.
      async shipOrder(orderId, edits) {
        if ((await commit((d) => applyPicked(d, orderId, edits))) === false) return null
        const shipmentId = isDemo ? nextNumber(dataRef.current.shipments, 'SHP') : `SHP-${Math.floor(Date.now() / 1000) % 1e8}`
        let rpcArgs = null
        const save = isDemo ? persist : () => rpc('ship_order', rpcArgs)
        const ok = await commit((d) => {
          const o = d.orders.find((x) => x.id === orderId)
          if (!o || o.status !== 'Picking') return d
          const lines = new Map(d.orderLines.filter((l) => l.orderId === orderId).map((l) => [l.id, l]))
          const picked = d.picks.filter((p) => lines.has(p.lineId) && p.pickedQty > 0)
          if (!picked.length) return d
          let stock = d.stock
          const moves = []
          for (const p of picked) {
            const productId = lines.get(p.lineId).productId
            if ((stock.find((s) => s.id === stockId(productId, p.locationId, p.lot))?.quantity || 0) < p.pickedQty) return d
            stock = withQuantity(stock, productId, p.locationId, (q) => q - p.pickedQty, p.lot)
            moves.push(movement(productId, p.locationId, p.lot, -p.pickedQty, 'shipment', orderId, user?.id))
          }
          const products = new Map(d.products.map((x) => [x.id, x]))
          const weight = picked.reduce((w, p) => w + p.pickedQty * (products.get(lines.get(p.lineId).productId)?.weightKg || 0), 0)
          const pieces = picked.reduce((n, p) => n + p.pickedQty, 0)
          const wh = d.warehouses.find((w) => w.id === o.warehouseId)
          const customer = d.customers.find((c) => c.id === o.customerId)
          const now = new Date()
          const eta = (o.requiredAt ? new Date(`${o.requiredAt}T17:00:00`) : new Date(now.getTime() + 2 * 86400000)).toISOString()
          const events = timeline('Pending', now, wh?.city || '', o.destination)
          rpcArgs = { p_order: orderId, p_shipment: shipmentId, p_events: events, p_eta: eta }
          const shipment = {
            id: shipmentId, customerId: o.customerId, customer: customer?.name || '', origin: wh?.city || '', destination: o.destination,
            status: 'Pending', carrier: null, mode: 'Road', weightKg: Math.max(1, Math.round(weight * 100) / 100), pieces: Math.max(1, pieces),
            valueUsd: 0, createdAt: now.toISOString(), eta, vehicleId: null, events,
          }
          return {
            ...d, stock, shipments: [shipment, ...d.shipments], movements: [...moves, ...(d.movements || [])],
            orders: d.orders.map((x) => (x.id === orderId ? { ...x, status: 'Shipped', shipmentId, shippedAt: now.toISOString() } : x)),
          }
        }, save)
        return ok ? shipmentId : null
      },
      cancelOrder: (orderId) => commit((d) => {
        const o = d.orders.find((x) => x.id === orderId)
        if (!o || !OPEN_ORDER.includes(o.status)) return d
        const mine = new Set(d.orderLines.filter((l) => l.orderId === orderId).map((l) => l.id))
        return { ...d, picks: d.picks.filter((p) => !mine.has(p.lineId)), orders: d.orders.map((x) => (x.id === orderId ? { ...x, status: 'Cancelled' } : x)) }
      }),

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
        return ok === false ? null : id
      },

      // One invoice per customer: delivered shipments not yet billed, plus warehouse services
      // (storage up to yesterday, handling of completed receipts and shipped orders).
      generateInvoices: () => commit((d) => {
        const billed = new Set(activeInvoices(d.invoices).flatMap((i) => i.shipmentIds))
        const invoices = [...d.invoices]
        let n = Math.max(2026100, ...invoices.filter((i) => i.id.startsWith('INV-')).map((i) => Number(i.id.split('-')[1])))
        let icv = nextIcv(invoices)
        const issuedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
        const seller = d.organizations[0] || {}
        for (const c of d.customers) {
          const list = d.shipments.filter((s) => s.customerId === c.id && s.status === 'Delivered' && !billed.has(s.id))
          const services = unbilledServices(d, c.id, billUntil)
          if (list.length || services.lines.length)
            invoices.push(buildInvoice({ id: `INV-${++n}`, customer: c, shipments: list, rates: d.rateCard, issuedAt, services, seller, icv: icv++, uuid: newUuid() }))
        }
        return invoices.length === d.invoices.length ? d : { ...d, invoices }
      }),
      saveServiceRates: (rates) => commit((d) => ({
        ...d,
        serviceRates: d.serviceRates.map((r) => {
          const x = rates.find((y) => y.code === r.code)
          return x && x.rate !== r.rate ? { ...r, rate: x.rate } : r
        }),
      })),

      markInvoicePaid: (id, paid) => commit((d) => ({
        ...d,
        invoices: d.invoices.map((i) => (i.id === id && i.kind !== 'credit' && i.status !== 'Credited'
          ? { ...i, status: paid ? 'Paid' : 'Unpaid', paidAt: paid ? new Date().toISOString() : null } : i)),
      })),

      // Cancels an unpaid invoice with a full credit note (ZATCA: issued invoices are never edited or deleted).
      // Its shipments and warehouse services become billable again. Returns the credit note id.
      async creditInvoice(invoiceId, reason) {
        const inv = data.invoices.find((i) => i.id === invoiceId)
        if (!inv || inv.kind === 'credit' || inv.status !== 'Unpaid' || !reason?.trim()) return null
        const n = Math.max(0, ...data.invoices.filter((i) => i.id.startsWith('CN-')).map((i) => Number(i.id.split('-')[1]) || 0))
        const note = buildCreditNote(inv, {
          id: isDemo ? `CN-${String(n + 1).padStart(5, '0')}` : `CN-${Math.floor(Date.now() / 1000) % 1e8}`,
          icv: nextIcv(data.invoices), uuid: newUuid(), issuedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), reason: reason.trim(),
        })
        const save = isDemo ? persist : () => rpc('credit_invoice', {
          p_invoice: invoiceId, p_id: note.id, p_uuid: note.uuid, p_icv: note.icv, p_issued_at: note.issuedAt, p_reason: note.reason,
        })
        const ok = await commit((d) => ({
          ...d,
          invoices: [...d.invoices.map((i) => (i.id === invoiceId ? { ...i, status: 'Credited' } : i)), note],
        }), save)
        return ok === false ? null : note.id
      },

      saveRates: (rates) => commit((d) => ({
        ...d,
        rateCard: d.rateCard.map((r) => {
          const n = rates.find((x) => x.mode === r.mode)
          return n && (n.baseFee !== r.baseFee || n.perKg !== r.perKg) ? { ...r, baseFee: n.baseFee, perKg: n.perKg } : r
        }),
      })),

      // ── last-mile delivery
      // items: [{ shipmentId?, reference?, customerId, city, districtId, address, recipient, phone }]
      addDeliveries: (items) => commit((d) => {
        if (!items.length) return d
        const base = Math.max(0, ...(d.deliveries || []).map((x) => Number(String(x.id).split('-')[1]) || 0))
        const stampId = Math.floor(Date.now() / 1000) % 1e8
        const added = items.map((x, i) => ({
          shipmentId: null, reference: null, address: '', recipient: '', phone: '', ...x,
          id: isDemo ? `DLV-${String(base + i + 1).padStart(5, '0')}` : `DLV-${stampId}${String(i).padStart(3, '0')}`,
          day: x.day || null, driverId: null, seq: null, status: 'Pending', attempts: [], nextAttemptAt: null, deliveredAt: null,
          confirmToken: null, confirmStatus: null, confirmSentAt: null, confirmedAt: null, timeWindow: null, locationLat: null, locationLng: null, customerNote: null,
          createdAt: new Date().toISOString(),
        }))
        return { ...d, deliveries: [...(d.deliveries || []), ...added] }
      }),

      // Plans a city's day: every open stop due by `day` (not yet attempted today) goes to one of `driverIds`.
      // Stops waiting for a second visit keep their driver. Returns the plan (routes and unplanned stops).
      async planDeliveries({ city, day, driverIds, now = new Date() }) {
        const d = dataRef.current
        const settings = settingsOf(d.organizations[0])
        const startMin = day === localDay(now.toISOString()) ? Math.max(0, minutesAfterStart(now, settings.startTime)) : 0
        const due = (x) => x.city === city && ['Pending', 'Assigned'].includes(x.status) && (!x.day || x.day <= day)
        const open = (d.deliveries || []).filter(due)
        const plan = planDay({ city, districts: d.districts || [], deliveries: open, history: d.deliveries || [], drivers: driverIds, settings, startMin })
        const assigned = new Map()
        plan.routes.forEach((r) => r.stops.forEach((st, i) => assigned.set(st.id, { driverId: r.driverId, seq: i + 1 })))
        const ok = await commit((x) => ({
          ...x,
          deliveries: x.deliveries.map((dl) => {
            if (!due(dl)) return dl
            const a = assigned.get(dl.id)
            const next = a ? { ...dl, day, status: 'Assigned', driverId: a.driverId, seq: a.seq } : { ...dl, status: 'Pending', driverId: null, seq: null }
            return next.status === dl.status && next.driverId === dl.driverId && next.seq === dl.seq && next.day === dl.day ? dl : next
          }),
        }))
        return ok === false ? null : plan
      },

      // The driver's result at the door. 'no_answer': come back the same day after the waiting time, where it
      // fits in the driver's remaining route; after the last allowed attempt (or if it no longer fits) the stop
      // moves to the next day. Returns 'delivered' | 'retry' | 'tomorrow'.
      async deliveryResult(id, result, now = new Date()) {
        const d = dataRef.current
        const dl = (d.deliveries || []).find((x) => x.id === id)
        if (!dl || !['Assigned', 'NoAnswer'].includes(dl.status)) return null
        const settings = settingsOf(d.organizations[0])
        const at = now.toISOString()
        const attempt = { at, result, driverId: dl.driverId }
        const today = localDay(at)
        let outcome = 'delivered'
        const ok = await commit((x) => {
          let deliveries = x.deliveries
          let shipments = x.shipments
          if (result === 'delivered') {
            deliveries = deliveries.map((y) => (y.id === id ? { ...y, status: 'Delivered', deliveredAt: at, nextAttemptAt: null, attempts: [...(y.attempts || []), attempt] } : y))
            if (dl.shipmentId) {
              shipments = shipments.map((s) => (s.id === dl.shipmentId && s.status !== 'Delivered'
                ? { ...s, status: 'Delivered', events: timeline('Delivered', new Date(s.createdAt), s.origin, s.destination) } : s))
            }
            return { ...x, deliveries, shipments, vehicles: syncVehicles(shipments, x.vehicles) }
          }
          const tries = attemptsOn(dl, today).length + 1
          const remaining = deliveries.filter((y) => y.id !== id && y.driverId === dl.driverId && y.day === dl.day && ['Assigned', 'NoAnswer'].includes(y.status))
            .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
          const nowMin = minutesAfterStart(now, settings.startTime)
          const slot = tries < settings.maxAttempts
            ? retrySlot({ city: dl.city, districts: x.districts || [], history: deliveries, remaining, stop: dl, from: dl.districtId, nowMin, notBeforeMin: nowMin + settings.retryMinutes, settings })
            : -1
          if (slot < 0) {
            outcome = 'tomorrow'
            deliveries = deliveries.map((y) => (y.id === id
              ? { ...y, status: 'Pending', day: nextDay(dl.day || today), driverId: null, seq: null, nextAttemptAt: null, attempts: [...(y.attempts || []), attempt] } : y))
          } else {
            outcome = 'retry'
            const order = [...remaining.slice(0, slot).map((y) => y.id), id, ...remaining.slice(slot).map((y) => y.id)]
            const seqOf = new Map(order.map((rid, i) => [rid, i + 1]))
            deliveries = deliveries.map((y) => {
              if (y.id === id) return { ...y, status: 'NoAnswer', seq: seqOf.get(id), nextAttemptAt: new Date(now.getTime() + settings.retryMinutes * 60000).toISOString(), attempts: [...(y.attempts || []), attempt] }
              return seqOf.has(y.id) && seqOf.get(y.id) !== y.seq ? { ...y, seq: seqOf.get(y.id) } : y
            })
          }
          return { ...x, deliveries }
        })
        return ok === false ? null : outcome
      },

      // Fetches the latest stops (customers' answers arrive from their confirmation links).
      refreshDeliveries,

      // Gives every open stop of a city's day that has a phone number a private confirmation link (once).
      // Returns the stops to message: [{ delivery, token }].
      async prepareConfirmations({ city, day }) {
        const d = dataRef.current
        const due = (x) => x.city === city && OPEN_DELIVERY.includes(x.status) && x.phone && (x.day === day || (!x.day && x.status === 'Pending'))
          && x.confirmStatus !== 'confirmed' && x.confirmStatus !== 'postponed'
        const list = (d.deliveries || []).filter(due)
        const tokens = new Map(list.map((x) => [x.id, x.confirmToken || newToken()]))
        const sentAt = new Date().toISOString()
        const ok = await commit((x) => ({
          ...x,
          deliveries: x.deliveries.map((y) => (tokens.has(y.id) && !y.confirmToken
            ? { ...y, confirmToken: tokens.get(y.id), confirmStatus: 'sent', confirmSentAt: sentAt } : y)),
        }))
        return ok === false ? null : list.map((x) => ({ delivery: dataRef.current.deliveries.find((y) => y.id === x.id), token: tokens.get(x.id) }))
      },

      // Sends the confirmation message to every stop of the day that has not had one. In demo mode nothing
      // leaves the browser: the same code runs with a pretend WhatsApp. Returns { sent, failed, errors } or null.
      async sendWhatsApp({ city, day }) {
        if (!isDemo) {
          try {
            const r = await invokeFunction('whatsapp-send', { action: 'send', city, day })
            await refreshDeliveries()
            return r
          } catch (e) { setError(translate(e.message)); return null }
        }
        const d = dataRef.current
        const org = d.organizations[0]
        const marks = new Map()
        const rows = []
        let n = (d.whatsappMessages || []).length
        const r = await sendBatch({
          org, confirm: dueForConfirm(d.deliveries || [], { day, city }), origin: window.location.origin,
          customers: new Map(d.customers.map((c) => [c.id, c.name])),
          repo: { markSent: async (id, token, at) => { marks.set(id, { token, at }) }, log: async (list) => { rows.push(...list) } },
          send: async () => ({ ok: true, id: `wamid.demo${++n}` }),
        })
        const ok = await commit((x) => ({
          ...x,
          deliveries: x.deliveries.map((y) => (marks.has(y.id) && !y.confirmStatus
            ? { ...y, confirmToken: y.confirmToken || marks.get(y.id).token, confirmStatus: 'sent', confirmSentAt: marks.get(y.id).at } : y)),
          whatsappMessages: [...rows.map((m) => ({ id: crypto.randomUUID(), ...m })), ...(x.whatsappMessages || [])],
        }))
        return ok === false ? null : r
      },

      // Recipient details of an open stop (name, mobile, address, district).
      updateDelivery: (id, fields) => commit((d) => ({
        ...d,
        deliveries: d.deliveries.map((x) => {
          if (x.id !== id || !OPEN_DELIVERY.includes(x.status)) return x
          const f = Object.fromEntries(Object.entries(fields).filter(([k]) => ['recipient', 'phone', 'address', 'districtId'].includes(k)))
          return { ...x, ...f, districtId: f.districtId === undefined ? x.districtId : f.districtId || null }
        }),
      })),

      cancelDelivery: (id) => commit((d) => ({
        ...d, deliveries: d.deliveries.map((x) => (x.id === id && OPEN_DELIVERY.includes(x.status) ? { ...x, status: 'Cancelled', driverId: null, seq: null } : x)),
      })),
      setDeliveryDistrict: (id, districtId) => commit((d) => ({
        ...d, deliveries: d.deliveries.map((x) => (x.id === id && x.districtId !== districtId ? { ...x, districtId: districtId || null } : x)),
      })),
      saveDistrict: (id, fields) => commit((d) => ({
        ...d, districts: d.districts.map((x) => (x.id === id ? { ...x, ...fields } : x)),
      })),
      // For a new company: the standard districts of Riyadh, Jeddah and Dammam (approximate centre points).
      addStandardDistricts: () => commit((d) => {
        const have = new Set((d.districts || []).map((x) => x.id))
        const add = STANDARD_DISTRICTS.filter((x) => !have.has(x.id)).map((x) => ({ ...x }))
        return add.length ? { ...d, districts: [...(d.districts || []), ...add] } : d
      }),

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
  }, [data, user, saving, error, commit, resetAll, setData])

  if (error && !data && !user?.needsOnboarding) {
    if (needsUpgrade(error)) {
      return (
        <div className="grid h-full place-items-center p-6">
          <div role="alert" className="max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <div className="font-semibold">{t('The database needs an update')}</div>
            <p className="mt-2">{t('Some tables are missing. In Supabase, open SQL Editor and run the files in supabase/migrations in order (001 to the last one), then refresh this page. Running a file again is safe.')}</p>
            <p className="mt-3 text-xs text-amber-800/80" dir="ltr">{error}</p>
          </div>
        </div>
      )
    }
    return <div className="grid h-full place-items-center p-6 text-center text-sm text-rose-700">{t("Could not load data:")} {error}</div>
  }
  if (user && !user.needsOnboarding && !data) {
    return <div className="grid h-full place-items-center text-sm text-slate-500">{t("Loading workspace…")}</div>
  }
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(Ctx)
