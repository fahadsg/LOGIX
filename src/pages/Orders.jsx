import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { isOrderLate, OPEN_ORDER } from '../data/inventory.js'
import { fmtDay } from '../data/mock.js'
import OrderBadge from '../components/OrderBadge.jsx'
import { useT } from '../i18n/index.jsx'

const FILTERS = { open: OPEN_ORDER, shipped: ['Shipped'], cancelled: ['Cancelled'], all: null }

export default function Orders() {
  const { t } = useT()
  const { orders, orderLines, picks, customers, warehouses } = useData()
  const { user } = useAuth()
  const isCustomer = user.role === 'customer'
  const [params, setParams] = useSearchParams()
  const filter = params.get('show') || 'open'
  const q = params.get('q') || ''
  const set = (k, v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })
  const name = (list, id) => list.find((x) => x.id === id)?.name || id

  const rows = orders
    .filter((o) => !FILTERS[filter] || FILTERS[filter].includes(o.status))
    .filter((o) => !q || `${o.id} ${o.reference || ''} ${name(customers, o.customerId)} ${o.destination}`.toLowerCase().includes(q.toLowerCase()))
    .map((o) => {
      const lines = orderLines.filter((l) => l.orderId === o.id)
      const ids = new Set(lines.map((l) => l.id))
      const mine = picks.filter((p) => ids.has(p.lineId))
      return { ...o, lines: lines.length, units: lines.reduce((n, l) => n + l.quantity, 0), picked: mine.reduce((n, p) => n + p.pickedQty, 0), listed: mine.reduce((n, p) => n + p.quantity, 0) }
    })
    .sort((a, b) => (OPEN_ORDER.includes(a.status) ? (a.requiredAt || '9').localeCompare(b.requiredAt || '9') : b.id.localeCompare(a.id)))

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t(isCustomer ? 'My orders' : 'Orders')}</h1>
          <p className="text-sm text-slate-500">{t(isCustomer ? 'Goods you asked us to send out, and where they are' : 'Outbound orders, picking and dispatch')}</p>
        </div>
        <Link to="/orders/new" className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
          <Plus size={16} /> {t(isCustomer ? 'Request a dispatch' : 'New order')}
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-md border border-slate-200 bg-white p-1">
          {[['open', t('Open')], ['shipped', t('order:Shipped')], ['cancelled', t('order:Cancelled')], ['all', t('All')]].map(([k, l]) => (
            <button key={k} onClick={() => set('show', k === 'open' ? '' : k)}
              className={`rounded px-3 py-1 text-sm font-medium ${filter === k ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => set('q', e.target.value)} placeholder={t("Search order, reference, customer or city")}
          className="w-full max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[900px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {[t('Order'), t('Customer'), t('Warehouse'), t('Destination'), t('Required by'), t('Lines'), t('Units'), t('Picked'), t('Status')].map((h, i) => (
                <th key={i} className={`px-4 py-3 font-medium ${i >= 5 && i <= 7 ? 'text-end' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link to={`/orders/${o.id}`} className="font-medium text-brand-700 hover:underline">{o.id}</Link>
                  {o.reference && <div className="text-xs text-slate-500"><bdi>{o.reference}</bdi></div>}
                </td>
                <td className="px-4 py-3 text-slate-600"><bdi>{name(customers, o.customerId)}</bdi></td>
                <td className="px-4 py-3 text-slate-600"><bdi>{name(warehouses, o.warehouseId)}</bdi></td>
                <td className="px-4 py-3 text-slate-600">{t(o.destination)}</td>
                <td className="px-4 py-3">
                  <span className={isOrderLate(o) ? 'font-medium text-rose-700' : 'text-slate-600'}>{fmtDay(o.requiredAt)}</span>
                  {isOrderLate(o) && <div className="text-xs text-rose-600">{t("Late")}</div>}
                </td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{o.lines}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{o.units.toLocaleString()}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{!o.listed || o.status === 'Cancelled' ? '—' : t('{a} of {b}', { a: o.picked.toLocaleString(), b: o.listed.toLocaleString() })}</td>
                <td className="px-4 py-3"><OrderBadge status={o.status} /></td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500">{orders.length ? t("No orders match.") : t(isCustomer ? 'No orders yet. Request a dispatch to have goods sent out.' : 'No orders yet. Create one when a customer asks for goods to be sent out.')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
