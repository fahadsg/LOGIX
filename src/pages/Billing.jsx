import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth, can } from '../data/auth.jsx'
import { fmtDate, fmtMoney, isOverdue, shipmentCharge, VAT_RATE } from '../data/mock.js'
import InvoiceBadge from '../components/InvoiceBadge.jsx'

function Rates() {
  const { rateCard, saveRates } = useData()
  const [rows, setRows] = useState(rateCard.map((r) => ({ ...r })))
  const [saved, setSaved] = useState(false)
  const dirty = rows.some((r, i) => r.baseFee !== rateCard[i].baseFee || r.perKg !== rateCard[i].perKg)
  const invalid = rows.some((r) => !(r.baseFee >= 0) || !(r.perKg >= 0))
  const set = (i, k) => (e) => { setSaved(false); setRows(rows.map((r, j) => (j === i ? { ...r, [k]: e.target.value === '' ? NaN : Number(e.target.value) } : r))) }

  return (
    <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">Rate card</h2>
      <p className="mt-1 text-xs text-slate-500">Charge per shipment = base fee + rate × weight. VAT {VAT_RATE * 100}% is added on invoices. Changes apply to invoices generated afterwards.</p>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
          <tr><th className="py-2 font-medium">Mode</th><th className="py-2 font-medium">Base fee (USD)</th><th className="py-2 font-medium">Per kg (USD)</th><th className="py-2 text-right font-medium">500 kg example</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={r.mode}>
              <td className="py-2.5 font-medium text-ink">{r.mode}</td>
              {['baseFee', 'perKg'].map((k) => (
                <td key={k} className="py-2.5 pr-3">
                  <input type="number" min="0" step="0.01" value={Number.isNaN(r[k]) ? '' : r[k]} onChange={set(i, k)}
                    className={`w-28 rounded-md border px-2 py-1 text-sm ${r[k] >= 0 ? 'border-slate-200' : 'border-rose-400'}`} />
                </td>
              ))}
              <td className="tabular py-2.5 text-right text-slate-600">{invalid ? '—' : fmtMoney(shipmentCharge({ mode: r.mode, weightKg: 500 }, rows))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex items-center justify-end gap-3">
        {saved && <span className="text-xs text-emerald-700">Saved</span>}
        <button disabled={!dirty || invalid} onClick={async () => setSaved(await saveRates(rows))}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">Save rates</button>
      </div>
    </section>
  )
}

export default function Billing() {
  const { invoices, customers, uninvoiced, generateInvoices } = useData()
  const { user } = useAuth()
  const manage = can(user, 'billing:manage')
  const [tab, setTab] = useState('invoices')
  const [filter, setFilter] = useState('All')
  const name = (id) => customers.find((c) => c.id === id)?.name || id

  const unpaid = invoices.filter((i) => i.status === 'Unpaid')
  const overdue = unpaid.filter((i) => isOverdue(i))
  const sum = (l) => l.reduce((t, i) => t + i.total, 0)
  const list = invoices
    .filter((i) => filter === 'All' || (filter === 'Overdue' ? isOverdue(i) : i.status === filter))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{user.role === 'customer' ? 'Invoices' : 'Billing'}</h1>
          <p className="text-sm text-slate-500">{invoices.length} invoices</p>
        </div>
        {manage && (
          <button onClick={generateInvoices} disabled={!uninvoiced.length}
            className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">
            <FileText size={16} /> {uninvoiced.length ? `Invoice ${uninvoiced.length} delivered shipment${uninvoiced.length === 1 ? '' : 's'}` : 'All delivered shipments invoiced'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[['Outstanding', fmtMoney(sum(unpaid)), `${unpaid.length} unpaid`, 'text-slate-500'],
          ['Overdue', fmtMoney(sum(overdue)), `${overdue.length} past due date`, overdue.length ? 'text-rose-700' : 'text-slate-500'],
          ['Paid', fmtMoney(sum(invoices.filter((i) => i.status === 'Paid'))), 'All time', 'text-slate-500']].map(([k, v, n, tone]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">{k}</div>
            <div className="tabular mt-1 text-2xl font-semibold text-ink">{v}</div>
            <div className={`text-xs ${tone}`}>{n}</div>
          </div>
        ))}
      </div>

      {manage && (
        <div className="flex gap-1 border-b border-slate-200">
          {[['invoices', 'Invoices'], ['rates', 'Rate card']].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>{l}</button>
          ))}
        </div>
      )}

      {tab === 'rates' && manage ? <Rates /> : (
        <>
          <div className="flex w-fit gap-1 rounded-md border border-slate-200 bg-white p-1">
            {['All', 'Unpaid', 'Overdue', 'Paid'].map((s) => (
              <button key={s} onClick={() => setFilter(s)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${filter === s ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{s}</button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>{['Invoice', 'Customer', 'Shipments', 'Issued', 'Due', 'Total', 'Status'].map((h) => <th key={h} className={`px-4 py-3 font-medium ${h === 'Total' ? 'text-right' : ''}`}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><Link to={`/billing/${i.id}`} className="font-medium text-brand-700 hover:underline">{i.id}</Link></td>
                    <td className="px-4 py-3 text-slate-700">{name(i.customerId)}</td>
                    <td className="tabular px-4 py-3 text-slate-600">{i.shipmentIds.length}</td>
                    <td className="px-4 py-3 text-slate-600">{fmtDate(i.issuedAt)}</td>
                    <td className={`px-4 py-3 ${isOverdue(i) ? 'text-rose-700' : 'text-slate-600'}`}>{fmtDate(i.dueAt)}</td>
                    <td className="tabular px-4 py-3 text-right font-medium text-ink">{fmtMoney(i.total)}</td>
                    <td className="px-4 py-3"><InvoiceBadge invoice={i} /></td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No invoices here.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
