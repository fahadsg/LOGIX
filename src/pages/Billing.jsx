import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { fmtDate, fmtMoney, isOverdue, shipmentCharge, VAT_RATE } from '../data/mock.js'
import { sellerGaps, signedTotal } from '../data/zatca.js'
import InvoiceBadge from '../components/InvoiceBadge.jsx'
import { useT } from '../i18n/index.jsx'

function Rates() {
  const { t } = useT()
  const { rateCard, saveRates, organization } = useData()
  const currency = organization.currency || 'SAR'
  const [rows, setRows] = useState(rateCard.map((r) => ({ ...r })))
  const [saved, setSaved] = useState(false)
  const dirty = rows.some((r, i) => r.baseFee !== rateCard[i].baseFee || r.perKg !== rateCard[i].perKg)
  const invalid = rows.some((r) => !(r.baseFee >= 0) || !(r.perKg >= 0))
  const set = (i, k) => (e) => { setSaved(false); setRows(rows.map((r, j) => (j === i ? { ...r, [k]: e.target.value === '' ? NaN : Number(e.target.value) } : r))) }

  return (
    <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">{t("Rate card")}</h2>
      <p className="mt-1 text-xs text-slate-500">{t('Charge per shipment = base fee + rate × weight. VAT {n}% is added on invoices. Changes apply to invoices generated afterwards.', { n: VAT_RATE * 100 })}</p>
      <table className="mt-4 w-full text-sm">
        <thead className="text-start text-xs uppercase tracking-wide text-slate-500">
          <tr><th className="py-2 font-medium">{t("Mode")}</th><th className="py-2 font-medium">{t('Base fee ({c})', { c: currency })}</th><th className="py-2 font-medium">{t('Per kg ({c})', { c: currency })}</th><th className="py-2 text-end font-medium">{t("500 kg example")}</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={r.mode}>
              <td className="py-2.5 font-medium text-ink">{t(r.mode)}</td>
              {['baseFee', 'perKg'].map((k) => (
                <td key={k} className="py-2.5 pe-3">
                  <input type="number" min="0" step="0.01" value={Number.isNaN(r[k]) ? '' : r[k]} onChange={set(i, k)}
                    className={`w-28 rounded-md border px-2 py-1 text-sm ${r[k] >= 0 ? 'border-slate-200' : 'border-rose-400'}`} />
                </td>
              ))}
              <td className="tabular py-2.5 text-end text-slate-600">{invalid ? '—' : fmtMoney(shipmentCharge({ mode: r.mode, weightKg: 500 }, rows))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex items-center justify-end gap-3">
        {saved && <span className="text-xs text-emerald-700">{t("Saved")}</span>}
        <button disabled={!dirty || invalid} onClick={async () => setSaved(await saveRates(rows))}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">{t("Save rates")}</button>
      </div>
    </section>
  )
}

const SERVICE_LABEL = { storage: 'Storage, per pallet per day', inbound: 'Inbound handling, per pallet received', outbound: 'Outbound handling, per pallet shipped' }

function ServiceRates() {
  const { t } = useT()
  const { serviceRates, saveServiceRates } = useData()
  const [rows, setRows] = useState(serviceRates.map((r) => ({ ...r })))
  const [saved, setSaved] = useState(false)
  const dirty = rows.some((r, i) => r.rate !== serviceRates[i].rate)
  const invalid = rows.some((r) => !(r.rate >= 0))
  return (
    <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">{t("Warehouse services")}</h2>
      <p className="mt-1 text-xs text-slate-500">{t("Storage is charged for the pallets each customer holds every day (the day's peak). Handling is charged per pallet of goods received and shipped.")}</p>
      <div className="mt-4 divide-y divide-slate-100">
        {rows.map((r, i) => (
          <label key={r.code} className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <span className="font-medium text-ink">{t(SERVICE_LABEL[r.code])}</span>
            <input type="number" min="0" step="0.01" value={Number.isNaN(r.rate) ? '' : r.rate} aria-label={t(SERVICE_LABEL[r.code])}
              onChange={(e) => { setSaved(false); setRows(rows.map((x, j) => (j === i ? { ...x, rate: e.target.value === '' ? NaN : Number(e.target.value) } : x))) }}
              className={`w-28 rounded-md border px-2 py-1 text-sm ${r.rate >= 0 ? 'border-slate-200' : 'border-rose-400'}`} />
          </label>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-end gap-3">
        {saved && <span className="text-xs text-emerald-700">{t("Saved")}</span>}
        <button disabled={!dirty || invalid} onClick={async () => setSaved(await saveServiceRates(rows))}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">{t("Save rates")}</button>
      </div>
    </section>
  )
}

// What the next "Generate invoices" will bill, per customer.
function ReadyToInvoice() {
  const { t } = useT()
  const { billable, rateCard } = useData()
  if (!billable.length) return null
  return (
    <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <div className="px-5 pt-4 text-sm font-semibold text-ink">{t("Ready to invoice")}</div>
      <table aria-label={t("Ready to invoice")} className="mt-2 w-full min-w-[640px] text-start text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>{['Customer', 'Shipments', 'Storage', 'Handling', 'Subtotal'].map((h, i) => <th key={h} className={`px-4 py-2 font-medium ${i ? 'text-end' : ''}`}>{t(h)}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {billable.map(({ customer, shipments, services }) => {
            const ship = shipments.reduce((n, s) => n + shipmentCharge(s, rateCard), 0)
            const storage = services.lines.filter((l) => l.code === 'storage').reduce((n, l) => n + l.amount, 0)
            const handling = services.amount - storage
            return (
              <tr key={customer.id}>
                <td className="px-4 py-2.5 text-ink"><bdi>{customer.name}</bdi></td>
                <td className="tabular px-4 py-2.5 text-end text-slate-600">{shipments.length ? `${fmtMoney(ship)} (${shipments.length})` : '—'}</td>
                <td className="tabular px-4 py-2.5 text-end text-slate-600">{storage ? fmtMoney(storage) : '—'}</td>
                <td className="tabular px-4 py-2.5 text-end text-slate-600">{handling ? fmtMoney(handling) : '—'}</td>
                <td className="tabular px-4 py-2.5 text-end font-medium text-ink">{fmtMoney(ship + services.amount)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="px-5 py-3 text-xs text-slate-500">{t("Storage is billed up to yesterday. VAT is added on the invoice.")}</p>
    </section>
  )
}

export default function Billing() {
  const { t } = useT()
  const { invoices, customers, billable, generateInvoices, organization } = useData()
  const { user } = useAuth()
  const manage = can(user, 'billing:manage')
  const [tab, setTab] = useState('invoices')
  const [filter, setFilter] = useState('All')
  const name = (id) => customers.find((c) => c.id === id)?.name || id

  const unpaid = invoices.filter((i) => i.status === 'Unpaid')
  const overdue = unpaid.filter((i) => isOverdue(i))
  const sum = (l) => l.reduce((t, i) => t + i.total, 0)
  const list = invoices
    .filter((i) => filter === 'All' || (filter === 'Overdue' ? isOverdue(i) : filter === 'Credit notes' ? i.kind === 'credit' : i.status === filter))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t(user.role === 'customer' ? 'Invoices' : 'Billing')}</h1>
          <p className="text-sm text-slate-500">{t('{n} invoices', { n: invoices.length })}</p>
        </div>
        {manage && (
          <button onClick={generateInvoices} disabled={!billable.length}
            className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">
            <FileText size={16} /> {billable.length ? t(billable.length === 1 ? 'Invoice 1 customer' : 'Invoice {n} customers', { n: billable.length }) : t('Nothing to invoice')}
          </button>
        )}
      </div>

      {manage && sellerGaps(organization).length > 0 && (
        <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t('For ZATCA-compliant tax invoices, complete the company profile: {fields}.', { fields: sellerGaps(organization).map((g) => t(g)).join(t(', ')) })}
          {' '}<Link to="/settings" className="font-medium underline">{t('Open settings')}</Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[['Outstanding', fmtMoney(sum(unpaid)), t('{n} unpaid', { n: unpaid.length }), 'text-slate-500'],
          ['Overdue', fmtMoney(sum(overdue)), t('{n} past due date', { n: overdue.length }), overdue.length ? 'text-rose-700' : 'text-slate-500'],
          ['Paid', fmtMoney(sum(invoices.filter((i) => i.status === 'Paid'))), t('All time'), 'text-slate-500']].map(([k, v, n, tone]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">{t(k)}</div>
            <div className="tabular mt-1 text-2xl font-semibold text-ink">{v}</div>
            <div className={`text-xs ${tone}`}>{n}</div>
          </div>
        ))}
      </div>

      {manage && (
        <div className="flex gap-1 border-b border-slate-200">
          {[['invoices', 'Invoices'], ['rates', 'Rate card']].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>{t(l)}</button>
          ))}
        </div>
      )}

      {tab === 'rates' && manage ? <div className="space-y-5"><Rates /><ServiceRates /></div> : (
        <>
          {manage && <ReadyToInvoice />}
          <div className="flex w-fit gap-1 rounded-md border border-slate-200 bg-white p-1">
            {['All', 'Unpaid', 'Overdue', 'Paid', 'Credit notes'].map((s) => (
              <button key={s} onClick={() => setFilter(s)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${filter === s ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t(s)}</button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table aria-label={t("Invoices")} className="w-full min-w-[720px] text-start text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>{['Invoice', 'Customer', 'Shipments', 'Issued', 'Due', 'Total', 'Status'].map((h) => <th key={h} className={`px-4 py-3 font-medium ${h === 'Total' ? 'text-end' : ''}`}>{t(h)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><Link to={`/billing/${i.id}`} className="font-medium text-brand-700 hover:underline">{i.id}</Link></td>
                    <td className="px-4 py-3 text-slate-700"><bdi>{name(i.customerId)}</bdi></td>
                    <td className="tabular px-4 py-3 text-slate-600">{i.shipmentIds.length}</td>
                    <td className="px-4 py-3 text-slate-600">{fmtDate(i.issuedAt)}</td>
                    <td className={`px-4 py-3 ${isOverdue(i) ? 'text-rose-700' : 'text-slate-600'}`}>{fmtDate(i.dueAt)}</td>
                    <td className="tabular px-4 py-3 text-end font-medium text-ink">{fmtMoney(signedTotal(i), i.currency)}</td>
                    <td className="px-4 py-3"><InvoiceBadge invoice={i} /></td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">{t("No invoices here.")}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
