import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { availableQty, onHand, todayStr } from '../data/inventory.js'
import { CITIES } from '../data/mock.js'
import Field, { inputClass as input } from '../components/Field.jsx'
import { useT } from '../i18n/index.jsx'

const isQty = (v) => Number.isInteger(Number(v)) && String(v).trim() !== '' && Number(v) >= 1

export default function OrderForm() {
  const { t } = useT()
  const { id } = useParams()
  const nav = useNavigate()
  const data = useData()
  const { orders, orderLines, customers, warehouses, products, locations, saveOrder } = data
  const { user } = useAuth()
  const staff = can(user, 'inventory')
  // Staff ship from warehouses with storage locations; customers from those holding their goods.
  const tracked = staff ? warehouses.filter((w) => locations.some((l) => l.warehouseId === w.id)) : warehouses
  const existing = id && orders.find((o) => o.id === id)
  const [f, setF] = useState(() => existing
    ? { ...existing, reference: existing.reference || '', notes: existing.notes || '', shipTo: existing.shipTo || '', requiredAt: existing.requiredAt || '' }
    : { customerId: customers[0]?.id || '', warehouseId: tracked[0]?.id || '', destination: '', shipTo: '', requiredAt: todayStr(), reference: '', notes: '' })
  const [lines, setLines] = useState(() => existing
    ? orderLines.filter((l) => l.orderId === id).map((l) => ({ id: l.id, productId: l.productId, quantity: l.quantity }))
    : [{ productId: '', quantity: '' }])
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  if (id && !existing) return <p className="py-16 text-center text-slate-600">{t('Order {id} was not found.', { id })}</p>
  if (existing && existing.status !== 'Open') return <p className="py-16 text-center text-slate-600">{t("Only open orders can be edited.")}</p>

  const own = products.filter((p) => p.customerId === f.customerId)
  const avail = (pid) => (f.warehouseId && pid ? (staff ? availableQty(data, f.warehouseId, pid, id) : onHand(data, f.warehouseId, pid)) : 0)
  const setLine = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)))
  const changeCustomer = (e) => { setF({ ...f, customerId: e.target.value }); setLines([{ productId: '', quantity: '' }]) }

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!f.customerId) x.customerId = t('Choose a customer')
    if (!f.warehouseId) x.warehouseId = t(staff ? 'Set up storage locations first' : 'You have no goods in our warehouses yet.')
    if (!f.destination) x.destination = t('Choose a city')
    const seen = new Set()
    lines.forEach((l, i) => {
      if (!l.productId) x[`p${i}`] = t('Choose a product')
      else if (seen.has(l.productId)) x[`p${i}`] = t('Already on this order')
      seen.add(l.productId)
      if (!isQty(l.quantity)) x[`q${i}`] = t('Whole number, 1 or more')
    })
    if (!lines.length) x.lines = t('Add at least one line')
    setErr(x)
    if (Object.keys(x).length) return
    const oid = await saveOrder(
      { ...(existing ? { id } : {}), customerId: f.customerId, warehouseId: f.warehouseId, destination: f.destination,
        shipTo: f.shipTo.trim() || null, requiredAt: f.requiredAt || null, reference: f.reference.trim() || null, notes: f.notes.trim() || null },
      lines.map((l) => ({ id: l.id, productId: l.productId, quantity: Number(l.quantity) })),
    )
    if (oid) nav(`/orders/${oid}`)
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-4xl space-y-5">
      <Link to={existing ? `/orders/${id}` : '/orders'} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={15} className="rtl:rotate-180" /> {t("Orders")}</Link>
      <h1 className="text-xl font-semibold text-ink">{existing ? t('Edit order {id}', { id }) : t(staff ? 'New order' : 'Request a dispatch')}</h1>

      {staff && !tracked.length && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("Orders are picked from storage locations, and no warehouse has any yet.")}{' '}
          <Link to="/inventory?tab=locations" className="font-medium underline">{t("Set up storage locations")}</Link>
        </div>
      )}

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <Field label={t("Customer")} error={err.customerId}>
          <select className={input} value={f.customerId} onChange={changeCustomer} disabled={!!existing}>
            {!customers.length && <option value="">{t("Add a customer first")}</option>}
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label={t("Ship from")} error={err.warehouseId}>
          <select className={input} value={f.warehouseId} onChange={set('warehouseId')}>
            {!tracked.length && <option value="">{t("None")}</option>}
            {tracked.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </Field>
        <Field label={t("Destination")} error={err.destination}>
          <select className={input} value={f.destination} onChange={set('destination')}>
            <option value="">{t("Choose…")}</option>
            {CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </select>
        </Field>
        <Field label={t("Ship to")} hint={t("Recipient or delivery address")}><input className={input} value={f.shipTo} onChange={set('shipTo')} /></Field>
        <Field label={t("Required by")}><input type="date" className={input} value={f.requiredAt} onChange={set('requiredAt')} /></Field>
        <Field label={t("Customer reference")} hint={t("Sales order or invoice number")}><input className={input} value={f.reference} onChange={set('reference')} dir="ltr" /></Field>
        <div className="sm:col-span-2"><Field label={t("Notes")}><input className={input} value={f.notes} onChange={set('notes')} /></Field></div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">{t("Products to send")}</h2>
          <button type="button" onClick={() => setLines([...lines, { productId: '', quantity: '' }])} disabled={!own.length}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Plus size={14} /> {t("Add line")}</button>
        </div>
        {!own.length ? (
          <p className="border-t border-slate-100 px-5 py-8 text-center text-sm text-slate-500">
            {t("This customer has no products yet.")}{' '}
            <Link to="/inventory?tab=products" className="font-medium text-brand-700 hover:underline">{t("Add products")}</Link>
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {lines.map((l, i) => {
              const a = avail(l.productId)
              const short = l.productId && isQty(l.quantity) && Number(l.quantity) > a
              return (
                <div key={l.id || i} className="grid items-start gap-3 px-5 py-3 sm:grid-cols-[1fr_10rem_auto]">
                  <Field label={t("Product")} error={err[`p${i}`]}
                    hint={l.productId ? t(staff ? '{n} available in this warehouse' : '{n} in stock in this warehouse', { n: a.toLocaleString() }) : undefined}>
                    <select className={input} value={l.productId} onChange={(e) => setLine(i, 'productId', e.target.value)}>
                      <option value="">{t("Choose…")}</option>
                      {own.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
                    </select>
                  </Field>
                  <Field label={t("Quantity")} error={err[`q${i}`]} hint={short ? t("More than available: the pick list will be short") : undefined}>
                    <input type="number" min="1" className={input} value={l.quantity} onChange={(e) => setLine(i, 'quantity', e.target.value)} />
                  </Field>
                  <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} disabled={lines.length === 1}
                    aria-label={t('Remove line {n}', { n: i + 1 })}
                    className="mt-7 rounded p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent"><Trash2 size={15} /></button>
                </div>
              )
            })}
          </div>
        )}
        {err.lines && <p className="px-5 pb-4 text-xs text-rose-600">{err.lines}</p>}
      </section>

      <div className="flex justify-end gap-2">
        <Link to={existing ? `/orders/${id}` : '/orders'} className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Cancel")}</Link>
        <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{existing ? t("Save order") : t(staff ? 'Create order' : 'Send request')}</button>
      </div>
    </form>
  )
}
