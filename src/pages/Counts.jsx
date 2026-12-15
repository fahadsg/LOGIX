import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { fmtDateTime } from '../data/mock.js'
import Modal from '../components/Modal.jsx'
import Field, { FormButtons, inputClass as input } from '../components/Field.jsx'
import { useT } from '../i18n/index.jsx'

const STYLE = { Open: 'bg-amber-50 text-amber-800', Completed: 'bg-emerald-50 text-emerald-700', Cancelled: 'bg-slate-100 text-slate-500' }
export const CountBadge = ({ status }) => {
  const { t } = useT()
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STYLE[status]}`}>{t(`count:${status}`)}</span>
}

function NewCount({ onDone }) {
  const { t } = useT()
  const { warehouses, locations, createCount } = useData()
  const tracked = warehouses.filter((w) => locations.some((l) => l.warehouseId === w.id))
  const [wid, setWid] = useState(tracked[0]?.id || '')
  const [zone, setZone] = useState('')
  const [err, setErr] = useState(null)
  const z = zone.trim().toUpperCase()
  const n = locations.filter((l) => l.warehouseId === wid && (!z || l.code.toUpperCase().startsWith(z))).length
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault()
      if (!n) { setErr(t('No locations match')); return }
      const id = await createCount(wid, z)
      if (id) onDone(id)
    }}>
      <Field label={t("Warehouse")}>
        <select className={input} value={wid} onChange={(e) => setWid(e.target.value)}>
          {!tracked.length && <option value="">{t("No storage locations yet")}</option>}
          {tracked.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </Field>
      <Field label={t("Zone or location code (optional)")} error={err} hint={t('{n} locations will be counted', { n })}>
        <input className={input} value={zone} onChange={(e) => { setZone(e.target.value); setErr(null) }} placeholder="A" dir="ltr" />
      </Field>
      <FormButtons onCancel={() => onDone(null)} saveLabel={t("Start count")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export default function Counts() {
  const { t } = useT()
  const nav = useNavigate()
  const { counts, countLines, warehouses } = useData()
  const [adding, setAdding] = useState(false)
  const rows = [...counts].sort((a, b) => (a.status === 'Open') === (b.status === 'Open') ? b.createdAt.localeCompare(a.createdAt) : a.status === 'Open' ? -1 : 1)
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t("Stock counts")}</h1>
          <p className="text-sm text-slate-500">{t("Count what is on the shelves and correct the stock")}</p>
        </div>
        <button onClick={() => setAdding(true)} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"><Plus size={16} /> {t("New count")}</button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>{[t('Count'), t('Warehouse'), t('Zone'), t('Lines'), t('Counted'), t('Differences'), t('Created'), t('Status')].map((h, i) => <th key={i} className={`px-4 py-3 font-medium ${i >= 3 && i <= 5 ? 'text-end' : ''}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => {
              const lines = countLines.filter((l) => l.countId === c.id)
              const counted = lines.filter((l) => l.countedQty != null)
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><Link to={`/counts/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.id}</Link></td>
                  <td className="px-4 py-3 text-slate-600"><bdi>{warehouses.find((w) => w.id === c.warehouseId)?.name || c.warehouseId}</bdi></td>
                  <td className="px-4 py-3 text-slate-600"><bdi>{c.zone || t('All')}</bdi></td>
                  <td className="tabular px-4 py-3 text-end text-slate-600">{lines.length}</td>
                  <td className="tabular px-4 py-3 text-end text-slate-600">{t('{a} of {b}', { a: counted.length, b: lines.length })}</td>
                  <td className="tabular px-4 py-3 text-end text-slate-600">{counted.filter((l) => l.countedQty !== l.expectedQty).length}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtDateTime(c.createdAt)}</td>
                  <td className="px-4 py-3"><CountBadge status={c.status} /></td>
                </tr>
              )
            })}
            {!rows.length && <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">{t("No counts yet. Start one for a zone of a warehouse.")}</td></tr>}
          </tbody>
        </table>
      </div>
      {adding && <Modal title={t("New count")} onClose={() => setAdding(false)}><NewCount onDone={(id) => { setAdding(false); if (id) nav(`/counts/${id}`) }} /></Modal>}
    </div>
  )
}
