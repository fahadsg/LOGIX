import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth, can } from '../data/auth.jsx'
import { fmtDate, fmtMoney, VAT_RATE } from '../data/mock.js'
import InvoiceBadge from '../components/InvoiceBadge.jsx'

export default function InvoiceDetail() {
  const { id } = useParams()
  const { invoices, customers, shipments, markInvoicePaid } = useData()
  const { user } = useAuth()
  const inv = invoices.find((i) => i.id === id)
  if (!inv) return <p className="py-16 text-center text-slate-600">Invoice {id} was not found.</p>
  const c = customers.find((x) => x.id === inv.customerId)
  const lines = inv.shipmentIds.map((sid) => shipments.find((s) => s.id === sid)).filter(Boolean)

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link to="/billing" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={16} /> Billing</Link>
        <div className="ml-auto flex gap-2">
          {can(user, 'billing:manage') && (
            <button onClick={() => markInvoicePaid(inv.id, inv.status !== 'Paid')}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              {inv.status === 'Paid' ? 'Mark as unpaid' : 'Mark as paid'}
            </button>
          )}
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            <Printer size={14} /> Print / PDF
          </button>
        </div>
      </div>

      <article className="rounded-lg border border-slate-200 bg-white p-8 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-6">
          <div>
            <div className="text-lg font-semibold text-ink">Shipline Logistics</div>
            <div className="text-sm text-slate-500">Riyadh, Saudi Arabia</div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold text-ink">Invoice</div>
            <div className="text-sm text-slate-600">{inv.id}</div>
            <div className="mt-1"><InvoiceBadge invoice={inv} /></div>
          </div>
        </header>

        <div className="mt-8 grid gap-6 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">Bill to</div>
            <div className="mt-1 font-medium text-ink">{c?.name}</div>
            <div className="text-slate-600">{c?.contactName}</div>
            <div className="text-slate-600">{c?.email}</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">Issued</div>
            <div className="mt-1 text-ink">{fmtDate(inv.issuedAt)}</div>
            <div className="mt-3 text-xs uppercase tracking-wide text-slate-500">Due</div>
            <div className="mt-1 text-ink">{fmtDate(inv.dueAt)}</div>
          </div>
          {inv.paidAt && (
            <div>
              <div className="text-xs uppercase tracking-wide text-slate-500">Paid</div>
              <div className="mt-1 text-ink">{fmtDate(inv.paidAt)}</div>
            </div>
          )}
        </div>

        <table className="mt-8 w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="py-2 font-medium">Shipment</th><th className="py-2 font-medium">Route</th><th className="py-2 font-medium">Mode</th><th className="py-2 text-right font-medium">Weight</th><th className="py-2 text-right font-medium">Amount</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 font-medium text-ink">{s.id}</td>
                <td className="py-2.5 text-slate-600">{s.origin} → {s.destination}</td>
                <td className="py-2.5 text-slate-600">{s.mode}</td>
                <td className="tabular py-2.5 text-right text-slate-600">{Number(s.weightKg).toLocaleString()} kg</td>
                <td className="tabular py-2.5 text-right text-ink">{fmtMoney(inv.lineAmounts?.[s.id] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-6 w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd className="tabular text-ink">{fmtMoney(inv.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">VAT {VAT_RATE * 100}%</dt><dd className="tabular text-ink">{fmtMoney(inv.vat)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt className="text-ink">Total</dt><dd className="tabular text-ink">{fmtMoney(inv.total)}</dd></div>
        </dl>
      </article>
    </div>
  )
}
