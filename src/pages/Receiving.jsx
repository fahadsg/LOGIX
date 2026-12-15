import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { isReceiptOverdue, OPEN_RECEIPT } from '../data/inventory.js'
import { fmtDay } from '../data/mock.js'
import ReceiptBadge from '../components/ReceiptBadge.jsx'
import { useT } from '../i18n/index.jsx'

const FILTERS = { open: OPEN_RECEIPT, completed: ['Completed'], cancelled: ['Cancelled'], all: null }

export default function Receiving() {
  const { t } = useT()
  const { receipts, receiptLines, customers, warehouses } = useData()
  const [params, setParams] = useSearchParams()
  const filter = params.get('show') || 'open'
  const q = params.get('q') || ''
  const set = (k, v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })
  const name = (list, id) => list.find((x) => x.id === id)?.name || id

  const rows = receipts
    .filter((r) => !FILTERS[filter] || FILTERS[filter].includes(r.status))
    .filter((r) => !q || `${r.id} ${r.reference || ''} ${name(customers, r.customerId)}`.toLowerCase().includes(q.toLowerCase()))
    .map((r) => {
      const lines = receiptLines.filter((l) => l.receiptId === r.id)
      return { ...r, lines: lines.length, expected: lines.reduce((n, l) => n + l.expectedQty, 0), received: lines.reduce((n, l) => n + l.receivedQty, 0) }
    })
    .sort((a, b) => (OPEN_RECEIPT.includes(a.status) ? (a.expectedAt || '').localeCompare(b.expectedAt || '') : b.id.localeCompare(a.id)))

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t("Receiving")}</h1>
          <p className="text-sm text-slate-500">{t("Expected deliveries, counting and put-away")}</p>
        </div>
        <Link to="/receiving/new" className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
          <Plus size={16} /> {t("New receipt")}
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-md border border-slate-200 bg-white p-1">
          {[['open', t('Open')], ['completed', t('receipt:Completed')], ['cancelled', t('receipt:Cancelled')], ['all', t('All')]].map(([k, l]) => (
            <button key={k} onClick={() => set('show', k === 'open' ? '' : k)}
              className={`rounded px-3 py-1 text-sm font-medium ${filter === k ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => set('q', e.target.value)} placeholder={t("Search receipt, reference or customer")}
          className="w-full max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[860px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {[t('Receipt'), t('Customer'), t('Warehouse'), t('Expected on'), t('Lines'), t('Expected units'), t('Received units'), t('Status')].map((h, i) => (
                <th key={i} className={`px-4 py-3 font-medium ${i >= 4 && i <= 6 ? 'text-end' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link to={`/receiving/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.id}</Link>
                  {r.reference && <div className="text-xs text-slate-500"><bdi>{r.reference}</bdi></div>}
                </td>
                <td className="px-4 py-3 text-slate-600"><bdi>{name(customers, r.customerId)}</bdi></td>
                <td className="px-4 py-3 text-slate-600"><bdi>{name(warehouses, r.warehouseId)}</bdi></td>
                <td className="px-4 py-3">
                  <span className={isReceiptOverdue(r) ? 'font-medium text-rose-700' : 'text-slate-600'}>{fmtDay(r.expectedAt)}</span>
                  {isReceiptOverdue(r) && <div className="text-xs text-rose-600">{t("Late")}</div>}
                </td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{r.lines}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{r.expected.toLocaleString()}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{r.received.toLocaleString()}</td>
                <td className="px-4 py-3"><ReceiptBadge status={r.status} /></td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">{receipts.length ? t("No receipts match.") : t("No receipts yet. Create one when a customer announces a delivery.")}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
