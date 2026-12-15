import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Wand2, CheckCheck } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { findProductByCode, goodQty, isReceiptOverdue, locationPallets, OPEN_RECEIPT, palletsOf, suggestLocation } from '../data/inventory.js'
import ScanButton from '../components/Scanner.jsx'
import Lot from '../components/Lot.jsx'
import { fmtDateTime, fmtDay } from '../data/mock.js'
import ReceiptBadge from '../components/ReceiptBadge.jsx'
import Confirm from '../components/Confirm.jsx'
import { useT } from '../i18n/index.jsx'

const cell = 'w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-end text-sm tabular outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
const toInt = (v) => (String(v).trim() === '' ? 0 : Number(v))

function Diff({ expected, received }) {
  const { t } = useT()
  const d = received - expected
  if (!received) return <span className="text-slate-400">—</span>
  if (!d) return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">{t("Matches")}</span>
  return <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">{d < 0 ? t('Short {n}', { n: -d }) : t('Over {n}', { n: d })}</span>
}

export default function ReceiptDetail() {
  const { t, dir } = useT()
  const { id } = useParams()
  const data = useData()
  const { receipts, receiptLines, products, locations, customers, warehouses, saveCount, completeReceipt, cancelReceipt } = data
  const r = receipts.find((x) => x.id === id)
  const saved = receiptLines.filter((l) => l.receiptId === id)
  const [edits, setEdits] = useState(() => Object.fromEntries(saved.map((l) => [l.id, { receivedQty: l.receivedQty, damagedQty: l.damagedQty, locationId: l.locationId || '', lot: l.lot || '', expiresOn: l.expiresOn || '' }])))
  const [err, setErr] = useState({})
  const [confirm, setConfirm] = useState(null)
  const [notice, setNotice] = useState(null)

  if (!r) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-slate-600">{t('Receipt {id} was not found.', { id })}</p>
        <Link to="/receiving" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">{t("Back to receiving")}</Link>
      </div>
    )
  }
  const open = OPEN_RECEIPT.includes(r.status)
  const product = (pid) => products.find((p) => p.id === pid)
  const whLocations = locations.filter((l) => l.warehouseId === r.warehouseId).sort((a, b) => a.code.localeCompare(b.code))
  const lines = saved.map((l) => ({ ...l, ...(open ? edits[l.id] || {} : {}) }))
  const setEdit = (lid, k, v) => { setEdits({ ...edits, [lid]: { ...edits[lid], [k]: v } }); setNotice(null) }
  const name = (list, x) => list.find((y) => y.id === x)?.name || x

  const asEdits = () => lines.map((l) => ({ id: l.id, receivedQty: toInt(l.receivedQty), damagedQty: toInt(l.damagedQty), locationId: l.locationId || null, lot: l.lot || null, expiresOn: l.expiresOn || null }))
  const lotted = lines.some((l) => product(l.productId)?.trackLots)
  // Scanning a product's barcode counts one more unit on its line.
  const scan = (code) => {
    const p = findProductByCode(products, code)
    const l = p && lines.find((x) => x.productId === p.id)
    if (!l) return { error: p ? t('{sku} is not on this receipt', { sku: p.sku }) : t('No product with code {code}', { code }) }
    const n = toInt(l.receivedQty) + 1
    setEdit(l.id, 'receivedQty', n)
    return t('{sku}: {n} received', { sku: p.sku, n })
  }
  const validate = (forCompletion) => {
    const x = {}
    for (const l of lines) {
      const rec = toInt(l.receivedQty), dmg = toInt(l.damagedQty)
      if (!Number.isInteger(rec) || rec < 0) x[`r${l.id}`] = t('Whole number, 0 or more')
      if (!Number.isInteger(dmg) || dmg < 0) x[`d${l.id}`] = t('Whole number, 0 or more')
      else if (dmg > rec) x[`d${l.id}`] = t('More than received')
      if (forCompletion && rec - dmg > 0 && !l.locationId) x[`l${l.id}`] = t('Choose a location')
      if (forCompletion && rec - dmg > 0 && product(l.productId)?.trackLots && !String(l.lot || '').trim()) x[`lot${l.id}`] = t('Enter the lot number')
    }
    if (forCompletion && !lines.some((l) => toInt(l.receivedQty) > 0)) x.all = t('Enter the received quantities first')
    setErr(x)
    return !Object.keys(x).length
  }

  // Fills empty put-away fields, keeping room for what earlier lines will add.
  const suggest = () => {
    const planned = new Map()
    const next = { ...edits }
    for (const l of lines) {
      const p = product(l.productId)
      const qty = goodQty({ receivedQty: toInt(l.receivedQty) || l.expectedQty, damagedQty: toInt(l.damagedQty) })
      const loc = l.locationId || suggestLocation(data, r.warehouseId, p, qty, planned)
      if (!loc) continue
      planned.set(loc, (planned.get(loc) || 0) + palletsOf(qty, p))
      next[l.id] = { ...next[l.id], locationId: loc }
    }
    setEdits(next)
  }
  const receiveAll = () => setEdits(Object.fromEntries(lines.map((l) => [l.id, { ...edits[l.id], receivedQty: toInt(l.receivedQty) || l.expectedQty }])))

  const save = async () => {
    if (!validate(false)) return
    const ok = await saveCount(r.id, asEdits())
    if (ok !== false) setNotice(t("Count saved."))
  }
  const askComplete = () => {
    if (!validate(true)) return
    const units = lines.reduce((n, l) => n + goodQty({ receivedQty: toInt(l.receivedQty), damagedQty: toInt(l.damagedQty) }), 0)
    const differ = lines.filter((l) => toInt(l.receivedQty) !== l.expectedQty).length
    const damaged = lines.reduce((n, l) => n + toInt(l.damagedQty), 0)
    setConfirm({ units, differ, damaged })
  }

  const totals = lines.reduce((a, l) => ({ e: a.e + l.expectedQty, r: a.r + toInt(l.receivedQty), d: a.d + toInt(l.damagedQty) }), { e: 0, r: 0, d: 0 })
  const shipment = r.shipmentId && data.shipments.find((s) => s.id === r.shipmentId)

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to="/receiving" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={15} className="rtl:rotate-180" /> {t("Receiving")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-ink">{t('Receipt {id}', { id: r.id })}</h1>
            <ReceiptBadge status={r.status} />
            {isReceiptOverdue(r) && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">{t("Late")}</span>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            <Link to={`/customers/${r.customerId}`} className="text-brand-700 hover:underline"><bdi>{name(customers, r.customerId)}</bdi></Link>
            {dir === 'rtl' ? ' ← ' : ' → '}<bdi>{name(warehouses, r.warehouseId)}</bdi>
          </p>
        </div>
        {open && (
          <div className="flex gap-2">
            <Link to={`/receiving/${r.id}/edit`} className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Pencil size={14} /> {t("Edit")}</Link>
            <button onClick={() => setConfirm({ cancel: true })} className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50">{t("Cancel receipt")}</button>
          </div>
        )}
      </div>

      <dl className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3 lg:grid-cols-6">
        {[
          [t('Expected on'), fmtDay(r.expectedAt)],
          [t('Customer reference'), r.reference ? <bdi>{r.reference}</bdi> : '—'],
          [t('Inbound shipment'), shipment ? <Link to={`/shipments/${shipment.id}`} className="text-brand-700 hover:underline">{shipment.id}</Link> : '—'],
          [t('Expected units'), totals.e.toLocaleString()],
          [t('Received units'), totals.r.toLocaleString()],
          [r.status === 'Completed' ? t('Completed') : t('Created'), fmtDateTime(r.completedAt || r.createdAt)],
        ].map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 font-medium text-ink">{v}</dd></div>)}
        {r.notes && <div className="sm:col-span-3 lg:col-span-6"><dt className="text-xs text-slate-500">{t("Notes")}</dt><dd className="mt-0.5 text-ink">{r.notes}</dd></div>}
      </dl>

      {open && !whLocations.length && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("This warehouse has no storage locations, so received stock has nowhere to go.")}{' '}
          <Link to={`/inventory?tab=locations&warehouse=${r.warehouseId}`} className="font-medium underline">{t("Set up storage locations")}</Link>
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        {open && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
            <h2 className="me-auto text-sm font-semibold text-ink">{t("Count and put away")}</h2>
            <ScanButton title={t("Scan received goods")} onCode={scan} />
            <button onClick={receiveAll} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><CheckCheck size={14} /> {t("Received as expected")}</button>
            <button onClick={suggest} disabled={!whLocations.length} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Wand2 size={14} /> {t("Suggest locations")}</button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {[t('Product'), t('Expected'), t('Received'), t('Damaged'), t('Into stock'), t('Difference'), t('Put-away location'), ...(lotted ? [t('Lot and expiry')] : [])].map((h, i) => (
                  <th key={i} className={`px-4 py-3 font-medium ${i >= 1 && i <= 4 ? 'text-end' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l) => {
                const p = product(l.productId)
                const rec = toInt(l.receivedQty), dmg = toInt(l.damagedQty)
                return (
                  <tr key={l.id} className="align-top">
                    <td className="px-4 py-3">
                      <Link to={`/inventory/products/${l.productId}`} className="font-medium text-brand-700 hover:underline"><bdi>{p?.sku || l.productId}</bdi></Link>
                      <div className="text-xs text-slate-500"><bdi>{p?.name}</bdi></div>
                    </td>
                    <td className="tabular px-4 py-3 text-end text-slate-600">{l.expectedQty.toLocaleString()}</td>
                    <td className="px-4 py-3 text-end">
                      {open ? <input type="number" min="0" className={cell} value={l.receivedQty} onChange={(e) => setEdit(l.id, 'receivedQty', e.target.value)} aria-label={t('Received {sku}', { sku: p?.sku })} /> : <span className="tabular">{rec.toLocaleString()}</span>}
                      {err[`r${l.id}`] && <div className="mt-1 text-xs text-rose-600">{err[`r${l.id}`]}</div>}
                    </td>
                    <td className="px-4 py-3 text-end">
                      {open ? <input type="number" min="0" className={cell} value={l.damagedQty} onChange={(e) => setEdit(l.id, 'damagedQty', e.target.value)} aria-label={t('Damaged {sku}', { sku: p?.sku })} /> : <span className={`tabular ${dmg ? 'text-rose-700' : ''}`}>{dmg.toLocaleString()}</span>}
                      {err[`d${l.id}`] && <div className="mt-1 text-xs text-rose-600">{err[`d${l.id}`]}</div>}
                    </td>
                    <td className="tabular px-4 py-3 text-end font-medium text-ink">
                      {Math.max(0, rec - dmg).toLocaleString()}
                      <div className="text-xs font-normal text-slate-500">{t('{n} pallets', { n: palletsOf(Math.max(0, rec - dmg), p) })}</div>
                    </td>
                    <td className="px-4 py-3"><Diff expected={l.expectedQty} received={rec} /></td>
                    <td className="px-4 py-3">
                      {open ? (
                        <select value={l.locationId || ''} onChange={(e) => setEdit(l.id, 'locationId', e.target.value)} aria-label={t('Location for {sku}', { sku: p?.sku })}
                          className="w-44 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
                          <option value="">{t("Choose…")}</option>
                          {whLocations.map((loc) => (
                            <option key={loc.id} value={loc.id}>{loc.code} · {t('{n} free', { n: Math.max(0, loc.capacityPallets - locationPallets(data, loc.id)) })}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-medium text-ink"><bdi>{locations.find((x) => x.id === l.locationId)?.code || '—'}</bdi></span>
                      )}
                      {err[`l${l.id}`] && <div className="mt-1 text-xs text-rose-600">{err[`l${l.id}`]}</div>}
                    </td>
                    {lotted && (
                      <td className="px-4 py-3">
                        {!p?.trackLots ? <span className="text-slate-400">—</span> : open ? (
                          <div className="space-y-1">
                            <input value={l.lot || ''} onChange={(e) => setEdit(l.id, 'lot', e.target.value)} placeholder={t("Lot")} dir="ltr" aria-label={t('Lot for {sku}', { sku: p?.sku })}
                              className="w-32 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm" />
                            <input type="date" value={l.expiresOn || ''} onChange={(e) => setEdit(l.id, 'expiresOn', e.target.value)} aria-label={t('Expiry for {sku}', { sku: p?.sku })}
                              className="block w-32 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm" />
                          </div>
                        ) : <Lot lot={l.lot} expiresOn={l.expiresOn} />}
                        {err[`lot${l.id}`] && <div className="mt-1 text-xs text-rose-600">{err[`lot${l.id}`]}</div>}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {open && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
            {err.all && <span className="me-auto text-sm text-rose-600">{err.all}</span>}
            {notice && <span className="me-auto text-sm text-emerald-700">{notice}</span>}
            <button onClick={save} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Save count")}</button>
            <button onClick={askComplete} disabled={!whLocations.length} className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">{t("Complete receipt")}</button>
          </div>
        )}
        {r.status === 'Completed' && (
          <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            {t('{n} units went into stock', { n: lines.reduce((n, l) => n + goodQty(l), 0).toLocaleString() })}
            {totals.d > 0 && ` · ${t('{n} damaged', { n: totals.d.toLocaleString() })}`}
            {totals.r !== totals.e && ` · ${totals.r < totals.e ? t('Short {n}', { n: totals.e - totals.r }) : t('Over {n}', { n: totals.r - totals.e })}`}
          </p>
        )}
      </section>

      {confirm?.cancel && (
        <Confirm title={t("Cancel receipt")} message={t('Cancel {id}? Nothing goes into stock.', { id: r.id })} confirmLabel={t("Cancel receipt")}
          onConfirm={() => cancelReceipt(r.id)} onClose={() => setConfirm(null)} />
      )}
      {confirm && !confirm.cancel && (
        <Confirm title={t("Complete receipt")} confirmLabel={t("Complete receipt")} onClose={() => setConfirm(null)}
          onConfirm={() => completeReceipt(r.id, asEdits())}
          message={[
            t('{n} units go into stock.', { n: confirm.units.toLocaleString() }),
            confirm.differ ? t('{n} lines differ from the notice.', { n: confirm.differ }) : null,
            confirm.damaged ? t('{n} damaged units stay out of stock.', { n: confirm.damaged.toLocaleString() }) : null,
            shipment && shipment.status !== 'Delivered' ? t('Shipment {id} will be marked delivered.', { id: shipment.id }) : null,
            t("This cannot be undone."),
          ].filter(Boolean).join(' ')} />
      )}
    </div>
  )
}
