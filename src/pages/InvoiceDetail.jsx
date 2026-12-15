import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Printer, FileCode2, Undo2 } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { fmtDateTime, fmtDay, fmtMoney } from '../data/mock.js'
import { VAT_RATE, invoiceLines, invoiceXml, partyOf, qrPayload } from '../data/zatca.js'
import InvoiceBadge from '../components/InvoiceBadge.jsx'
import Lane from '../components/Lane.jsx'
import Modal from '../components/Modal.jsx'
import QrCode from '../components/QrCode.jsx'
import { useT, translate } from '../i18n/index.jsx'

const TITLE = { standard: 'Tax invoice', simplified: 'Simplified tax invoice', credit: 'Credit note' }

function Party({ p, label }) {
  const { t } = useT()
  if (!p) return null
  return (
    <div className="text-sm">
      <div className="text-xs uppercase tracking-wide text-slate-500">{t(label)}</div>
      <div className="mt-1 font-medium text-ink"><bdi>{p.name}</bdi></div>
      {p.address && <div className="text-slate-600"><bdi>{[p.buildingNumber, p.address, p.district].filter(Boolean).join(t(', '))}</bdi></div>}
      {(p.city || p.country) && <div className="text-slate-600">{[p.city && t(p.city), p.postalCode, p.country && t(p.country)].filter(Boolean).join(t(', '))}</div>}
      {p.vatNumber && <div className="text-slate-600">{t('VAT number')}: <span className="tabular">{p.vatNumber}</span></div>}
      {p.crNumber && <div className="text-slate-600">{t('CR number')}: <span className="tabular">{p.crNumber}</span></div>}
    </div>
  )
}

function CreditForm({ inv, onDone }) {
  const { t } = useT()
  const { creditInvoice } = useData()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault()
      if (!reason.trim()) return
      setBusy(true)
      onDone(await creditInvoice(inv.id, reason))
    }}>
      <p className="text-sm text-slate-600">{t('A credit note cancels invoice {id} in full. Its shipments and warehouse services can then be invoiced again, for example after correcting rates or customer details.', { id: inv.id })}</p>
      <label className="block text-sm font-medium text-slate-700">{t('Reason')}
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required autoFocus
          className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => onDone(null)} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t('Cancel')}</button>
        <button disabled={!reason.trim() || busy} className="rounded-md bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-40">{t('Issue credit note')}</button>
      </div>
    </form>
  )
}

export default function InvoiceDetail() {
  const { t } = useT()
  const { id } = useParams()
  const { invoices, customers, shipments, markInvoicePaid, organization: org } = useData()
  const { user } = useAuth()
  const [crediting, setCrediting] = useState(false)
  const navigate = useNavigate()
  const inv = invoices.find((i) => i.id === id)
  if (!inv) return <p className="py-16 text-center text-slate-600">{t('Invoice {id} was not found.', { id })}</p>
  const c = customers.find((x) => x.id === inv.customerId)
  // Invoices from before e-invoicing have no frozen details: fall back to the current ones.
  const seller = inv.seller || partyOf(org)
  const buyer = inv.buyer || partyOf(c)
  const lines = invoiceLines(inv, shipments)
  const cur = inv.currency || 'USD'
  const money = (n) => fmtMoney(n, cur)
  const credit = inv.kind === 'credit'
  const creditNote = invoices.find((i) => i.kind === 'credit' && i.originalId === inv.id)
  const manage = can(user, 'billing:manage')
  const title = TITLE[credit ? 'credit' : inv.invoiceType || 'simplified']
  const name = (l) => (l.kind === 'shipment'
    ? `${t('Freight')} ${l.shipment ? `${t(l.shipment.origin)} → ${t(l.shipment.destination)}` : ''} (${l.ref})`
    : t(`service:${l.ref}`))

  const downloadXml = () => {
    const xml = invoiceXml(inv, { seller, buyer: inv.invoiceType === 'standard' || credit ? buyer : { ...buyer, vatNumber: '' }, lines, names: lines.map(name) })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }))
    a.download = `${inv.id}.xml`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const btn = 'inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50'
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link to="/billing" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={16} className="rtl:rotate-180" /> {t("Billing")}</Link>
        <div className="ms-auto flex flex-wrap gap-2">
          {manage && !credit && inv.status !== 'Credited' && (
            <button onClick={() => markInvoicePaid(inv.id, inv.status !== 'Paid')} className={btn}>
              {t(inv.status === 'Paid' ? 'Mark as unpaid' : 'Mark as paid')}
            </button>
          )}
          {manage && !credit && inv.status === 'Unpaid' && (
            <button onClick={() => setCrediting(true)} className={btn}><Undo2 size={14} /> {t('Issue credit note')}</button>
          )}
          {inv.uuid && <button onClick={downloadXml} className={btn}><FileCode2 size={14} /> {t('Download XML')}</button>}
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            <Printer size={14} /> {t("Print / PDF")}
          </button>
        </div>
      </div>

      {credit && (
        <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 print:hidden">
          {t('Credit note for invoice')} <Link to={`/billing/${inv.originalId}`} className="font-medium text-brand-700 hover:underline">{inv.originalId}</Link>
        </div>
      )}
      {creditNote && (
        <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 print:hidden">
          {t('Cancelled by credit note')} <Link to={`/billing/${creditNote.id}`} className="font-medium text-brand-700 hover:underline">{creditNote.id}</Link>
        </div>
      )}

      <article className="rounded-lg border border-slate-200 bg-white p-8 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-6">
          <Party p={seller} label="Seller" />
          <div className="text-end">
            {/* ZATCA: the title must be in Arabic; English is shown too. */}
            <div className="text-2xl font-semibold text-ink" lang="ar" dir="rtl">{translate(title, {}, 'ar')}</div>
            <div className="text-sm font-medium text-slate-600" lang="en" dir="ltr">{title}</div>
            <div className="mt-1 text-sm text-slate-600">{inv.id}</div>
            <div className="mt-1"><InvoiceBadge invoice={inv} /></div>
          </div>
        </header>

        <div className="mt-8 grid gap-6 text-sm sm:grid-cols-3">
          <Party p={buyer} label={credit ? 'Customer' : 'Bill to'} />
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">{t("Issued")}</div>
            <div className="mt-1 text-ink">{fmtDateTime(inv.issuedAt)}</div>
            <div className="mt-3 text-xs uppercase tracking-wide text-slate-500">{t("Supply date")}</div>
            <div className="mt-1 text-ink">{inv.periodTo ? fmtDay(inv.periodTo) : fmtDateTime(inv.issuedAt)}</div>
            {!credit && <>
              <div className="mt-3 text-xs uppercase tracking-wide text-slate-500">{t("Due")}</div>
              <div className="mt-1 text-ink">{fmtDay(inv.dueAt.slice(0, 10))}</div>
            </>}
          </div>
          <div>
            {credit && <>
              <div className="text-xs uppercase tracking-wide text-slate-500">{t("Original invoice")}</div>
              <div className="mt-1 text-ink">{inv.originalId}</div>
              <div className="mt-3 text-xs uppercase tracking-wide text-slate-500">{t("Reason")}</div>
              <div className="mt-1 text-ink"><bdi>{inv.reason}</bdi></div>
            </>}
            {inv.paidAt && <>
              <div className="text-xs uppercase tracking-wide text-slate-500">{t("Paid")}</div>
              <div className="mt-1 text-ink">{fmtDateTime(inv.paidAt)}</div>
            </>}
            {inv.icv != null && <div className="mt-3 text-xs text-slate-500">{t('Invoice counter')}: <span className="tabular">{inv.icv}</span></div>}
            {inv.uuid && <div className="break-all text-xs text-slate-500">UUID: <span className="tabular">{inv.uuid}</span></div>}
          </div>
        </div>

        <table aria-label={t('Invoice lines')} className="mt-8 w-full text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2 text-start font-medium">{t("Description")}</th>
              <th className="py-2 text-end font-medium">{t("Quantity")}</th>
              <th className="py-2 text-end font-medium">{t("Unit price")}</th>
              <th className="py-2 text-end font-medium">{t("Taxable amount")}</th>
              <th className="py-2 text-end font-medium">{t('VAT {n}%', { n: VAT_RATE * 100 })}</th>
              <th className="py-2 text-end font-medium">{t("Total incl. VAT")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l) => (
              <tr key={`${l.kind}:${l.ref}`}>
                <td className="py-2.5 pe-3">
                  {l.kind === 'shipment' ? <>
                    <div className="font-medium text-ink">{t('Freight')} · {l.ref}</div>
                    {l.shipment && <div className="text-xs text-slate-500"><Lane from={l.shipment.origin} to={l.shipment.destination} /> · {t(l.shipment.mode)} · {t('{n} kg', { n: Number(l.shipment.weightKg).toLocaleString() })}</div>}
                  </> : <>
                    <div className="font-medium text-ink">{t(`service:${l.ref}`)}</div>
                    <div className="text-xs text-slate-500">
                      {l.ref === 'storage' ? t('{from} to {to}', { from: fmtDay(l.service.from), to: fmtDay(l.service.to) }) : <bdi>{(l.service.refs || []).join(', ')}</bdi>}
                    </div>
                  </>}
                </td>
                <td className="tabular py-2.5 text-end text-slate-600">
                  {l.kind === 'shipment' ? 1 : l.ref === 'storage' ? t('{n} pallet-days', { n: l.quantity.toLocaleString() }) : t('{n} pallets', { n: l.quantity.toLocaleString() })}
                </td>
                <td className="tabular py-2.5 text-end text-slate-600">{money(l.price)}</td>
                <td className="tabular py-2.5 text-end text-slate-600">{money(l.net)}</td>
                <td className="tabular py-2.5 text-end text-slate-600">{money(l.vat)}</td>
                <td className="tabular py-2.5 text-end text-ink">{money(l.gross)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          {inv.uuid && seller?.vatNumber
            ? <QrCode value={qrPayload(inv, seller)} size={132} label={t('ZATCA QR code')} />
            : <div />}
          <dl className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">{t("Total excl. VAT")}</dt><dd className="tabular text-ink">{money(inv.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">{t('VAT {n}%', { n: VAT_RATE * 100 })}</dt><dd className="tabular text-ink">{money(inv.vat)}</dd></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt className="text-ink">{t("Total incl. VAT")}</dt><dd className="tabular text-ink">{money(inv.total)}</dd></div>
          </dl>
        </div>
      </article>

      {crediting && (
        <Modal title={t('Issue credit note')} onClose={() => setCrediting(false)}>
          <CreditForm inv={inv} onDone={(noteId) => { setCrediting(false); if (noteId) navigate(`/billing/${noteId}`) }} />
        </Modal>
      )}
    </div>
  )
}
