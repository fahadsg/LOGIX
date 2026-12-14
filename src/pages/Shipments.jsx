import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Plus } from 'lucide-react'
import { STATUSES, fmtDate } from '../data/mock.js'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import StatusBadge from '../components/StatusBadge.jsx'

const PAGE = 12

export default function Shipments() {
  const { shipments } = useData()
  const { user } = useAuth()
  const isCustomer = user.role === 'customer'
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [page, setPage] = useState(0)

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return shipments.filter(
      (s) =>
        (status === 'All' || s.status === status) &&
        (!t || [s.id, s.customer, s.origin, s.destination].some((v) => v.toLowerCase().includes(t))),
    )
  }, [q, status, shipments])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const view = rows.slice(page * PAGE, page * PAGE + PAGE)

  const exportCsv = () => {
    const head = ['id', 'customer', 'origin', 'destination', 'status', 'carrier', 'mode', 'weightKg', 'eta']
    const csv = [head.join(','), ...rows.map((s) => head.map((k) => `"${s[k]}"`).join(','))].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'shipments.csv'
    a.click()
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Shipments</h1>
          <p className="text-sm text-slate-500">{rows.length} of {shipments.length} shipments</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Download size={16} /> Export CSV
          </button>
          <Link to="/shipments/new" className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
            <Plus size={16} /> {isCustomer ? 'Book shipment' : 'New shipment'}
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(0) }}
          placeholder="Search ID, customer or city"
          className="w-full max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <div className="flex flex-wrap gap-1 rounded-md border border-slate-200 bg-white p-1">
          {['All', ...STATUSES].map((s) => (
            <button
              key={s}
              onClick={() => { setStatus(s); setPage(0) }}
              className={`rounded px-2.5 py-1 text-xs font-medium ${status === s ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {['Shipment', 'Customer', 'Route', 'Mode', 'Weight', 'ETA', 'Status'].map((h) => (
                <th key={h} className={`px-4 py-3 font-medium ${h === 'Weight' ? 'text-right' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {view.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3"><Link to={`/shipments/${s.id}`} className="font-medium text-brand-700 hover:underline">{s.id}</Link></td>
                <td className="px-4 py-3 text-slate-700">{s.customer}</td>
                <td className="px-4 py-3 text-slate-600">{s.origin} → {s.destination}</td>
                <td className="px-4 py-3 text-slate-600">{s.mode}</td>
                <td className="tabular px-4 py-3 text-right text-slate-600">{s.weightKg.toLocaleString()} kg</td>
                <td className="px-4 py-3 text-slate-600">{fmtDate(s.eta)}</td>
                <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
              </tr>
            ))}
            {!view.length && (
              <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No shipments match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-600">
        <span>Page {page + 1} of {pages}</span>
        <div className="flex gap-2">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40">Previous</button>
          <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40">Next</button>
        </div>
      </div>
    </div>
  )
}
