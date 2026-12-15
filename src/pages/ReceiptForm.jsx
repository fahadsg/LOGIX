import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { OPEN_RECEIPT, todayStr } from '../data/inventory.js'
import Field, { inputClass as input } from '../components/Field.jsx'
import { useT } from '../i18n/index.jsx'

const isQty = (v) => Number.isInteger(Number(v)) && String(v).trim() !== '' && Number(v) >= 1

export default function ReceiptForm() {
  const { t, dir } = useT()
  const { id } = useParams()
  const nav = useNavigate()
  const { receipts, receiptLines, customers, warehouses, products, shipments, saveReceipt } = useData()
  const existing = id && receipts.find((r) => r.id === id)
  const [f, setF] = useState(() => existing
    ? { ...existing, reference: existing.reference || '', notes: existing.notes || '', shipmentId: existing.shipmentId || '' }
    : { customerId: customers[0]?.id || '', warehouseId: warehouses[0]?.id || '', expectedAt: todayStr(), reference: '', shipmentId: '', notes: '' })
  const [lines, setLines] = useState(() => existing
    ? receiptLines.filter((l) => l.receiptId === id).map((l) => ({ id: l.id, productId: l.productId, expectedQty: l.expectedQty, received: l.receivedQty > 0 }))
    : [{ productId: '', expectedQty: '' }])
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  if (id && !existing) return <p className="py-16 text-center text-slate-600">{t('Receipt {id} was not found.', { id })}</p>
  if (existing && !OPEN_RECEIPT.includes(existing.status)) return <p className="py-16 text-center text-slate-600">{t("Only open receipts can be edited.")}</p>

  const own = products.filter((p) => p.customerId === f.customerId)
  const warehouse = warehouses.find((w) => w.id === f.warehouseId)
  const inbound = shipments.filter((s) => s.customerId === f.customerId && s.status !== 'Delivered')
    .sort((a, b) => (b.destination === warehouse?.city) - (a.destination === warehouse?.city))
  const setLine = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)))
  const changeCustomer = (e) => { setF({ ...f, customerId: e.target.value, shipmentId: '' }); setLines([{ productId: '', expectedQty: '' }]) }

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!f.customerId) x.customerId = t('Choose a customer')
    if (!f.warehouseId) x.warehouseId = t('Add a warehouse first')
    if (!f.expectedAt) x.expectedAt = t('Choose a date')
    const seen = new Set()
    lines.forEach((l, i) => {
      if (!l.productId) x[`p${i}`] = t('Choose a product')
      else if (seen.has(l.productId)) x[`p${i}`] = t('Already on this receipt')
      seen.add(l.productId)
      if (!isQty(l.expectedQty)) x[`q${i}`] = t('Whole number, 1 or more')
    })
    if (!lines.length) x.lines = t('Add at least one line')
    setErr(x)
    if (Object.keys(x).length) return
    const rid = await saveReceipt(
      { ...(existing ? { id } : {}), customerId: f.customerId, warehouseId: f.warehouseId, expectedAt: f.expectedAt,
        reference: f.reference.trim() || null, shipmentId: f.shipmentId || null, notes: f.notes.trim() || null },
      lines.map((l) => ({ id: l.id, productId: l.productId, expectedQty: Number(l.expectedQty) })),
    )
    if (rid) nav(`/receiving/${rid}`)
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-4xl space-y-5">
      <Link to={existing ? `/receiving/${id}` : '/receiving'} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={15} className="rtl:rotate-180" /> {t("Receiving")}</Link>
      <h1 className="text-xl font-semibold text-ink">{existing ? t('Edit receipt {id}', { id }) : t("New receipt")}</h1>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <Field label={t("Customer")} error={err.customerId}>
          <select className={input} value={f.customerId} onChange={changeCustomer} disabled={!!existing}>
            {!customers.length && <option value="">{t("Add a customer first")}</option>}
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label={t("Warehouse")} error={err.warehouseId}>
          <select className={input} value={f.warehouseId} onChange={set('warehouseId')} disabled={existing?.status === 'Receiving'}>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </Field>
        <Field label={t("Expected on")} error={err.expectedAt}><input type="date" className={input} value={f.expectedAt || ''} onChange={set('expectedAt')} /></Field>
        <Field label={t("Customer reference")} hint={t("PO, ASN or invoice number")}><input className={input} value={f.reference} onChange={set('reference')} dir="ltr" /></Field>
        <Field label={t("Inbound shipment (optional)")} hint={t("Marked delivered when this receipt is completed")}>
          <select className={input} value={f.shipmentId} onChange={set('shipmentId')}>
            <option value="">{t("None")}</option>
            {inbound.map((s) => <option key={s.id} value={s.id}>{s.id} · {t(s.origin)} {dir === 'rtl' ? '←' : '→'} {t(s.destination)} · {t(s.status)}</option>)}
          </select>
        </Field>
        <Field label={t("Notes")}><input className={input} value={f.notes} onChange={set('notes')} /></Field>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">{t("Expected products")}</h2>
          <button type="button" onClick={() => setLines([...lines, { productId: '', expectedQty: '' }])} disabled={!own.length}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Plus size={14} /> {t("Add line")}</button>
        </div>
        {!own.length ? (
          <p className="border-t border-slate-100 px-5 py-8 text-center text-sm text-slate-500">
            {t("This customer has no products yet.")}{' '}
            <Link to="/inventory?tab=products" className="font-medium text-brand-700 hover:underline">{t("Add products")}</Link>
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {lines.map((l, i) => (
              <div key={l.id || i} className="grid items-start gap-3 px-5 py-3 sm:grid-cols-[1fr_10rem_auto]">
                <Field label={t("Product")} error={err[`p${i}`]}>
                  <select className={input} value={l.productId} onChange={(e) => setLine(i, 'productId', e.target.value)} disabled={l.received}>
                    <option value="">{t("Choose…")}</option>
                    {own.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
                  </select>
                </Field>
                <Field label={t("Expected quantity")} error={err[`q${i}`]}>
                  <input type="number" min="1" className={input} value={l.expectedQty} onChange={(e) => setLine(i, 'expectedQty', e.target.value)} />
                </Field>
                <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} disabled={l.received || lines.length === 1}
                  title={l.received ? t("Already counted: cannot remove") : undefined} aria-label={t('Remove line {n}', { n: i + 1 })}
                  className="mt-7 rounded p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        )}
        {err.lines && <p className="px-5 pb-4 text-xs text-rose-600">{err.lines}</p>}
      </section>

      <div className="flex justify-end gap-2">
        <Link to={existing ? `/receiving/${id}` : '/receiving'} className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Cancel")}</Link>
        <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{existing ? t("Save receipt") : t("Create receipt")}</button>
      </div>
    </form>
  )
}
