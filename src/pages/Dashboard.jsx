import { Link } from 'react-router-dom'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { weeklyVolume, STATUSES, fmtDate } from '../data/mock.js'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import StatusBadge from '../components/StatusBadge.jsx'

function Stat({ label, value, note, tone = 'text-slate-500' }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold text-ink">{value}</div>
      <div className={`mt-1 text-xs ${tone}`}>{note}</div>
    </div>
  )
}

export default function Dashboard() {
  const { shipments } = useData()
  const { user } = useAuth()
  const isCustomer = user.role === 'customer'
  const count = (s) => shipments.filter((x) => x.status === s).length
  const active = shipments.filter((x) => !['Delivered', 'Pending'].includes(x.status)).length
  const delivered = count('Delivered')
  const delayed = count('Delayed')
  const onTime = delivered + delayed ? Math.round((delivered / (delivered + delayed)) * 100) : 100

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">{isCustomer ? `Welcome, ${user.fullName}` : 'Operations overview'}</h1>
        <p className="text-sm text-slate-500">{isCustomer ? 'Your shipments at a glance' : 'Last 30 days across all lanes'}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Active shipments" value={active} note="Picked up → out for delivery" />
        <Stat label="Delivered" value={delivered} note="Completed in the period" tone="text-emerald-700" />
        <Stat label="Delayed" value={delayed} note="Needs attention" tone="text-rose-700" />
        <Stat label="On-time rate" value={`${onTime}%`} note="Target 95%" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {!isCustomer && <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-ink">Weekly volume</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyVolume} barGap={2}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
                <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" width={32} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="shipments" name="Created" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="delivered" name="Delivered" fill="#14857a" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>}

        <section className={`rounded-lg border border-slate-200 bg-white p-5 ${isCustomer ? 'lg:col-span-3' : ''}`}>
          <h2 className="text-sm font-semibold text-ink">By status</h2>
          <ul className="mt-4 space-y-3">
            {STATUSES.map((s) => {
              const n = count(s)
              return (
                <li key={s}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">{s}</span>
                    <span className="tabular font-medium text-ink">{n}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                    <div
                      className={`h-1.5 rounded-full ${s === 'Delayed' ? 'bg-rose-500' : 'bg-brand-500'}`}
                      style={{ width: `${shipments.length ? (n / shipments.length) * 100 : 0}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">Recent shipments</h2>
          <Link to="/shipments" className="text-sm font-medium text-brand-600 hover:underline">View all</Link>
        </div>
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {shipments.slice(0, 6).map((s) => (
            <li key={s.id}>
              <Link to={`/shipments/${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm hover:bg-slate-50">
                <span className="w-28 font-medium text-ink">{s.id}</span>
                <span className="min-w-40 flex-1 text-slate-600">{s.origin} → {s.destination}</span>
                {!isCustomer && <span className="hidden w-40 text-slate-500 md:block">{s.customer}</span>}
                <span className="w-20 text-slate-500">ETA {fmtDate(s.eta)}</span>
                <StatusBadge status={s.status} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
