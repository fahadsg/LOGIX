import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth, can } from '../data/auth.jsx'
import { fmtMoney, CITIES } from '../data/mock.js'
import Modal from '../components/Modal.jsx'

const input = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
const blank = { name: '', contactName: '', email: '', phone: '', city: 'Riyadh', paymentTermsDays: 30 }

export function CustomerForm({ initial = blank, onDone }) {
  const { saveCustomer, customers } = useData()
  const [f, setF] = useState(initial)
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!f.name.trim()) x.name = 'Company name is required'
    else if (customers.some((c) => c.id !== f.id && c.name.toLowerCase() === f.name.trim().toLowerCase())) x.name = 'A customer with this name exists'
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) x.email = 'Enter a valid email'
    if (!(Number(f.paymentTermsDays) >= 0)) x.paymentTermsDays = 'Must be 0 or more'
    setErr(x)
    if (Object.keys(x).length) return
    const id = await saveCustomer({ ...f, name: f.name.trim(), paymentTermsDays: Number(f.paymentTermsDays) })
    if (id) onDone(id)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <label className="block text-sm font-medium text-slate-700">Company name
        <input className={input} value={f.name} onChange={set('name')} autoFocus />
        {err.name && <span className="mt-1 block text-xs text-rose-600">{err.name}</span>}
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">Contact person<input className={input} value={f.contactName} onChange={set('contactName')} /></label>
        <label className="block text-sm font-medium text-slate-700">Phone<input className={input} value={f.phone} onChange={set('phone')} /></label>
        <label className="block text-sm font-medium text-slate-700">Email
          <input type="email" className={input} value={f.email} onChange={set('email')} />
          {err.email && <span className="mt-1 block text-xs text-rose-600">{err.email}</span>}
        </label>
        <label className="block text-sm font-medium text-slate-700">City
          <select className={input} value={f.city} onChange={set('city')}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="block text-sm font-medium text-slate-700">Payment terms (days)
          <input type="number" min="0" className={input} value={f.paymentTermsDays} onChange={set('paymentTermsDays')} />
          {err.paymentTermsDays && <span className="mt-1 block text-xs text-rose-600">{err.paymentTermsDays}</span>}
        </label>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={() => onDone(null)} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
        <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Save customer</button>
      </div>
    </form>
  )
}

export default function Customers() {
  const { customers, shipments, invoices } = useData()
  const { user } = useAuth()
  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')

  const rows = customers
    .filter((c) => !q || `${c.name} ${c.contactName} ${c.city}`.toLowerCase().includes(q.toLowerCase()))
    .map((c) => {
      const ship = shipments.filter((s) => s.customerId === c.id)
      return {
        ...c,
        total: ship.length,
        active: ship.filter((s) => !['Delivered', 'Pending'].includes(s.status)).length,
        balance: invoices.filter((i) => i.customerId === c.id && i.status === 'Unpaid').reduce((t, i) => t + i.total, 0),
      }
    })

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Customers</h1>
          <p className="text-sm text-slate-500">{customers.length} accounts</p>
        </div>
        {can(user, 'customers:edit') && (
          <button onClick={() => setAdding(true)} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
            <Plus size={16} /> New customer
          </button>
        )}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, contact or city"
        className="w-full max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>{['Customer', 'Contact', 'City', 'Terms', 'Shipments', 'Active', 'Open balance'].map((h, i) => <th key={h} className={`px-4 py-3 font-medium ${i >= 4 ? 'text-right' : ''}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-3"><Link to={`/customers/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.name}</Link><div className="text-xs text-slate-500">{c.id}</div></td>
                <td className="px-4 py-3 text-slate-600">{c.contactName || '—'}<div className="text-xs text-slate-500">{c.email}</div></td>
                <td className="px-4 py-3 text-slate-600">{c.city}</td>
                <td className="px-4 py-3 text-slate-600">Net {c.paymentTermsDays}</td>
                <td className="tabular px-4 py-3 text-right text-slate-600">{c.total}</td>
                <td className="tabular px-4 py-3 text-right text-slate-600">{c.active}</td>
                <td className={`tabular px-4 py-3 text-right ${c.balance ? 'font-medium text-ink' : 'text-slate-400'}`}>{fmtMoney(c.balance)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No customers match.</td></tr>}
          </tbody>
        </table>
      </div>

      {adding && (
        <Modal title="New customer" onClose={() => setAdding(false)}>
          <CustomerForm onDone={() => setAdding(false)} />
        </Modal>
      )}
    </div>
  )
}
