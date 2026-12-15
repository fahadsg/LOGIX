import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCheck, Plus } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { findProductByCode } from '../data/inventory.js'
import { fmtDateTime } from '../data/mock.js'
import { CountBadge } from './Counts.jsx'
import Confirm from '../components/Confirm.jsx'
import Modal from '../components/Modal.jsx'
import ScanButton from '../components/Scanner.jsx'
import Field, { FormButtons, inputClass as input } from '../components/Field.jsx'
import { useT } from '../i18n/index.jsx'

const cell = 'w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-end text-sm tabular outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
const val = (v) => (v === '' || v == null ? null : Number(v))

function FoundForm({ count, onDone }) {
  const { t } = useT()
  const { locations, products, saveCountLines } = useData()
  const locs = locations.filter((l) => l.warehouseId === count.warehouseId && (!count.zone || l.code.toUpperCase().startsWith(count.zone))).sort((a, b) => a.code.localeCompare(b.code))
  const [f, setF] = useState({ locationId: locs[0]?.id || '', productId: products[0]?.id || '', lot: '', countedQty: '' })
  const [err, setErr] = useState({})
  const product = products.find((p) => p.id === f.productId)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault()
      const x = {}
      if (!Number.isInteger(Number(f.countedQty)) || String(f.countedQty).trim() === '' || Number(f.countedQty) < 1) x.countedQty = t('Whole number, 1 or more')
      if (product?.trackLots && !f.lot.trim()) x.lot = t('Enter the lot number')
      setErr(x)
      if (Object.keys(x).length) return
      if ((await saveCountLines(count.id, [], [{ ...f, countedQty: Number(f.countedQty) }])) !== false) onDone()
    }}>
      <Field label={t("Location")}><select className={input} value={f.locationId} onChange={set('locationId')}>{locs.map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}</select></Field>
      <Field label={t("Product")}><select className={input} value={f.productId} onChange={set('productId')}>{products.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {product?.trackLots && <Field label={t("Lot")} error={err.lot}><input className={input} value={f.lot} onChange={set('lot')} dir="ltr" /></Field>}
        <Field label={t("Counted")} error={err.countedQty}><input type="number" min="1" className={input} value={f.countedQty} onChange={set('countedQty')} /></Field>
      </div>
      <FormButtons onCancel={onDone} saveLabel={t("Add line")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export default function CountDetail() {
  const { t } = useT()
  const { id } = useParams()
  const { counts, countLines, products, locations, warehouses, saveCountLines, completeCount, cancelCount } = useData()
  const c = counts.find((x) => x.id === id)
  const [edits, setEdits] = useState({})
  const [here, setHere] = useState(null) // location being counted (set by scanning its label)
  const [modal, setModal] = useState(null)
  const [notice, setNotice] = useState(null)
  if (!c) return <p className="py-16 text-center text-slate-600">{t('Count {id} was not found.', { id })}</p>
  const open = c.status === 'Open'
  const code = (lid) => locations.find((l) => l.id === lid)?.code || lid
  const rows = countLines.filter((l) => l.countId === id)
    .map((l) => ({ ...l, countedQty: l.id in edits ? val(edits[l.id]) : l.countedQty, product: products.find((p) => p.id === l.productId) }))
    .sort((a, b) => code(a.locationId).localeCompare(code(b.locationId)) || (a.product?.sku || '').localeCompare(b.product?.sku || ''))
  const setEdit = (lid, v) => { setEdits((e) => ({ ...e, [lid]: v })); setNotice(null) }
  const asEdits = () => Object.entries(edits).map(([lid, v]) => ({ id: lid, countedQty: val(v) }))
  const counted = rows.filter((l) => l.countedQty != null)
  const differ = counted.filter((l) => l.countedQty !== l.expectedQty)
  const net = differ.reduce((n, l) => n + l.countedQty - l.expectedQty, 0)

  // Scan a location label to say where you are, then the goods there: each scan counts one unit.
  const scan = (raw) => {
    const s = raw.trim().toUpperCase()
    const loc = locations.find((l) => l.warehouseId === c.warehouseId && (l.code.toUpperCase() === s || l.id.toUpperCase() === s))
    if (loc) { setHere(loc.id); return t('Counting {code}', { code: loc.code }) }
    const p = findProductByCode(products, raw)
    if (!p) return { error: t('No product or location with code {code}', { code: raw }) }
    const line = rows.find((l) => l.productId === p.id && (!here || l.locationId === here))
    if (!line) return { error: here ? t('{sku} is not expected at {code}: add it as found', { sku: p.sku, code: code(here) }) : t('Scan a location label first') }
    const n = (line.countedQty || 0) + 1
    setEdit(line.id, n)
    return t('{sku} at {code}: {n}', { sku: p.sku, code: code(line.locationId), n })
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to="/counts" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={15} className="rtl:rotate-180" /> {t("Stock counts")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3"><h1 className="text-xl font-semibold text-ink">{t('Count {id}', { id: c.id })}</h1><CountBadge status={c.status} /></div>
          <p className="mt-1 text-sm text-slate-500"><bdi>{warehouses.find((w) => w.id === c.warehouseId)?.name}</bdi> · {c.zone ? t('Zone {zone}', { zone: c.zone }) : t('All locations')} · {fmtDateTime(c.completedAt || c.createdAt)}</p>
        </div>
        {open && <button onClick={() => setModal('cancel')} className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50">{t("Cancel count")}</button>}
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[[t('Counted'), t('{a} of {b}', { a: counted.length, b: rows.length })], [t('Differences'), differ.length], [t('Net change'), <span key="n" dir="ltr">{net > 0 ? '+' : ''}{net.toLocaleString()}</span>]].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-sm text-slate-500">{k}</div><div className="tabular mt-1 text-xl font-semibold text-ink">{v}</div></div>
        ))}
      </div>

      <section className="rounded-lg border border-slate-200 bg-white">
        {open && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
            <h2 className="me-auto text-sm font-semibold text-ink">{here ? t('Counting {code}', { code: code(here) }) : t("Count lines")}</h2>
            <ScanButton title={t("Scan locations and goods")} onCode={scan} />
            <button onClick={() => setEdits({ ...edits, ...Object.fromEntries(rows.filter((l) => l.countedQty == null).map((l) => [l.id, l.expectedQty])) })}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><CheckCheck size={14} /> {t("Rest as expected")}</button>
            <button onClick={() => setModal('found')} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><Plus size={14} /> {t("Add item found")}</button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>{[t('Location'), t('Product'), t('Lot'), t('Expected'), t('Counted'), t('Difference')].map((h, i) => <th key={i} className={`px-4 py-3 font-medium ${i >= 3 ? 'text-end' : ''}`}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((l) => {
                const d = l.countedQty == null ? null : l.countedQty - l.expectedQty
                return (
                  <tr key={l.id} className={l.locationId === here ? 'bg-brand-50/40' : ''}>
                    <td className="px-4 py-3 font-semibold text-ink"><bdi>{code(l.locationId)}</bdi></td>
                    <td className="px-4 py-3"><bdi className="font-medium text-ink">{l.product?.sku}</bdi><div className="text-xs text-slate-500"><bdi>{l.product?.name}</bdi></div></td>
                    <td className="px-4 py-3 text-slate-600">{l.lot ? <bdi>{l.lot}</bdi> : '—'}</td>
                    <td className="tabular px-4 py-3 text-end text-slate-600">{l.expectedQty.toLocaleString()}</td>
                    <td className="px-4 py-3 text-end">
                      {open ? <input type="number" min="0" className={cell} value={l.countedQty ?? ''} onChange={(e) => setEdit(l.id, e.target.value)} aria-label={t('Counted {sku} at {code}', { sku: l.product?.sku, code: code(l.locationId) })} />
                        : <span className="tabular">{l.countedQty?.toLocaleString() ?? '—'}</span>}
                    </td>
                    <td className="px-4 py-3 text-end">
                      {d == null ? <span className="text-slate-400">—</span> : d === 0
                        ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">{t("Matches")}</span>
                        : <span className="tabular rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800" dir="ltr">{d > 0 ? '+' : ''}{d.toLocaleString()}</span>}
                    </td>
                  </tr>
                )
              })}
              {!rows.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500">{t("These locations are empty. Add any goods you find.")}</td></tr>}
            </tbody>
          </table>
        </div>
        {open && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
            {notice && <span className={`me-auto text-sm ${notice.error ? 'text-rose-600' : 'text-emerald-700'}`}>{notice.text}</span>}
            <button onClick={async () => { if ((await saveCountLines(c.id, asEdits())) !== false) { setEdits({}); setNotice({ text: t("Count saved.") }) } }}
              className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Save count")}</button>
            <button onClick={() => (counted.length < rows.length ? setNotice({ error: true, text: t('{n} lines still to count', { n: rows.length - counted.length }) }) : setModal('complete'))}
              className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{t("Complete count")}</button>
          </div>
        )}
      </section>

      {modal === 'found' && <Modal title={t("Add item found")} onClose={() => setModal(null)}><FoundForm count={c} onDone={() => setModal(null)} /></Modal>}
      {modal === 'cancel' && <Confirm title={t("Cancel count")} message={t('Cancel {id}? Stock is not changed.', { id: c.id })} confirmLabel={t("Cancel count")} onConfirm={() => cancelCount(c.id)} onClose={() => setModal(null)} />}
      {modal === 'complete' && (
        <Confirm title={t("Complete count")} confirmLabel={t("Complete count")} onClose={() => setModal(null)}
          onConfirm={async () => { if ((await completeCount(c.id, asEdits())) !== false) setEdits({}) }}
          message={[differ.length ? t('{n} lines differ; stock is set to the counted quantities (net {net}).', { n: differ.length, net: `${net > 0 ? '+' : ''}${net}` }) : t("Everything matches; stock stays as it is."), t("This cannot be undone.")].join(' ')} />
      )}
    </div>
  )
}
