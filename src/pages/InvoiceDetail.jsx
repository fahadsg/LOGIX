import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { fmtDate, fmtDay, fmtMoney, VAT_RATE } from '../data/mock.js'
import InvoiceBadge from '../components/InvoiceBadge.jsx'
import Lane from '../components/Lane.jsx'
import { useT } from '../i18n/index.jsx'

export default function InvoiceDetail() {
  const { t } = useT()
  const { id } = useParams()
  const { invoices, customers, shipments, markInvoicePaid, organization: org } = useData()
  const { user } = useAuth()
  const inv = invoices.find((i) => i.id === id)
  if (!inv) return <p className="py-16 text-center text-slate-600">Invoice {id} was not found.</p>
  const c = customers.find((x) => x.id === inv.customerId)
  const lines = inv.shipmentIds.map((sid) => shipments.find((s) => s.id === sid)).filter(Boolean)

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link to="/billing" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={16} className="rtl:rotate-180" /> {t("Billing")}</Link>
        <div className="ms-auto flex gap-2">
          {can(user, 'billing:manage') && (
            <button onClick={() => markInvoicePaid(inv.id, inv.status !== 'Paid')}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              {t(inv.status === 'Paid' ? 'Mark as unpaid' : 'Mark as paid')}
            </button>
          )}
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            <Printer size={14} /> {t("Print / PDF")}
          </button>
        </div>
      </div>

      <article className="rounded-lg border border-slate-200 bg-white p-8 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-6">
          <div>
            <div className="text-lg font-semibold text-ink"><bdi>{org.legalName || org.name}</bdi></div>
            <div className="text-sm text-slate-500"><bdi>{org.address}</bdi></div>
            <div className="text-sm text-slate-500">{[org.city && t(org.city), org.country && t(org.country)].filter(Boolean).join(t(", "))}</div>
            {org.vatNumber && <div className="text-sm text-slate-500">{t("VAT number")}: <span className="tabular">{org.vatNumber}</span></div>}
          </div>
          <div className="text-end">
            <div className="text-2xl font-semibold text-ink">{t("Invoice")}</div>
            <div className="text-sm text-slate-600">{inv.id}</div>
            <div className="mt-1"><InvoiceBadge invoice={inv} /></div>
          </div>
        </header>

        <div className="mt-8 grid gap-6 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">{t("Bill to")}</div>
            <div className="mt-1 font-medium text-ink"><bdi>{c?.name}</bdi></div>
            <div className="text-slate-600"><bdi>{c?.contactName}</bdi></div>
            <div className="text-slate-600">{c?.email}</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">{t("Issued")}</div>
            <div className="mt-1 text-ink">{fmtDate(inv.issuedAt)}</div>
            <div className="mt-3 text-xs uppercase tracking-wide text-slate-500">{t("Due")}</div>
            <div className="mt-1 text-ink">{fmtDate(inv.dueAt)}</div>
          </div>
          {inv.paidAt && (
            <div>
              <div className="text-xs uppercase tracking-wide text-slate-500">{t("Paid")}</div>
              <div className="mt-1 text-ink">{fmtDate(inv.paidAt)}</div>
            </div>
          )}
        </div>

        {lines.length > 0 && <table className="mt-8 w-full text-sm">
          <thead className="border-b border-slate-200 text-start text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="py-2 font-medium">{t("Shipment")}</th><th className="py-2 font-medium">{t("Route")}</th><th className="py-2 font-medium">{t("Mode")}</th><th className="py-2 text-end font-medium">{t("Weight")}</th><th className="py-2 text-end font-medium">{t("Amount")}</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 font-medium text-ink">{s.id}</td>
                <td className="py-2.5 text-slate-600"><Lane from={s.origin} to={s.destination} /></td>
                <td className="py-2.5 text-slate-600">{t(s.mode)}</td>
                <td className="tabular py-2.5 text-end text-slate-600">{t('{n} kg', { n: Number(s.weightKg).toLocaleString() })}</td>
                <td className="tabular py-2.5 text-end text-ink">{fmtMoney(inv.lineAmounts?.[s.id] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>}

        {inv.serviceLines?.length > 0 && (
          <table className="mt-8 w-full text-sm">
            <thead className="border-b border-slate-200 text-start text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="py-2 font-medium">{t("Warehouse services")}</th><th className="py-2 text-end font-medium">{t("Quantity")}</th><th className="py-2 text-end font-medium">{t("Rate")}</th><th className="py-2 text-end font-medium">{t("Amount")}</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inv.serviceLines.map((l) => (
                <tr key={l.code}>
                  <td className="py-2.5">
                    <div className="font-medium text-ink">{t(`service:${l.code}`)}</div>
                    <div className="text-xs text-slate-500">
                      {l.code === 'storage' ? t('{from} to {to}', { from: fmtDay(l.from), to: fmtDay(l.to) }) : <bdi>{(l.refs || []).join(', ')}</bdi>}
                    </div>
                  </td>
                  <td className="tabular py-2.5 text-end text-slate-600">{l.code === 'storage' ? t('{n} pallet-days', { n: l.quantity.toLocaleString() }) : t('{n} pallets', { n: l.quantity.toLocaleString() })}</td>
                  <td className="tabular py-2.5 text-end text-slate-600">{fmtMoney(l.rate)}</td>
                  <td className="tabular py-2.5 text-end text-ink">{fmtMoney(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <dl className="ms-auto mt-6 w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">{t("Subtotal")}</dt><dd className="tabular text-ink">{fmtMoney(inv.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">{t('VAT {n}%', { n: VAT_RATE * 100 })}</dt><dd className="tabular text-ink">{fmtMoney(inv.vat)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt className="text-ink">{t("Total")}</dt><dd className="tabular text-ink">{fmtMoney(inv.total)}</dd></div>
        </dl>
      </article>
    </div>
  )
}
