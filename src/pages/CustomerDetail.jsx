import { signedTotal } from '../data/zatca.js'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { fmtDate, fmtMoney } from '../data/mock.js'
import StatusBadge from '../components/StatusBadge.jsx'
import InvoiceBadge from '../components/InvoiceBadge.jsx'
import Modal from '../components/Modal.jsx'
import { CustomerForm } from './Customers.jsx'
import Lane from '../components/Lane.jsx'
import { useT } from '../i18n/index.jsx'

export default function CustomerDetail() {
  const { t } = useT()
  const { id } = useParams()
  const { customers, shipments, invoices } = useData()
  const { user } = useAuth()
  const [editing, setEditing] = useState(false)
  const c = customers.find((x) => x.id === id)
  if (!c) return <p className="py-16 text-center text-slate-600">Customer {id} was not found.</p>

  const ship = shipments.filter((s) => s.customerId === c.id)
  const inv = invoices.filter((i) => i.customerId === c.id)
  const open = inv.filter((i) => i.status === 'Unpaid').reduce((t, i) => t + i.total, 0)
  const billed = inv.reduce((t, i) => t + (i.status === 'Credited' ? 0 : signedTotal(i) + (i.kind === 'credit' ? i.total : 0)), 0)

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to="/customers" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={16} className="rtl:rotate-180" /> {t("Customers")}</Link>
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink"><bdi>{c.name}</bdi></h1>
          <p className="text-sm text-slate-500">{c.id} · {t(c.city)} · {t('Net {n}', { n: c.paymentTermsDays })}{c.vatNumber && <> · {t('VAT number')} <span className="tabular">{c.vatNumber}</span></>}</p>
        </div>
        {can(user, 'customers:edit') && (
          <button onClick={() => setEditing(true)} className="ms-auto inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Pencil size={14} /> {t("Edit")}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[['Contact', c.contactName || '—', c.email], ['Shipments', ship.length, t('{n} delivered', { n: ship.filter((s) => s.status === 'Delivered').length })],
          ['Billed to date', fmtMoney(billed), t('{n} invoices', { n: inv.length })], ['Open balance', fmtMoney(open), t(t(open ? 'Awaiting payment' : 'Nothing due'))]].map(([k, v, n]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">{t(k)}</div>
            <div className="tabular mt-1 truncate text-lg font-semibold text-ink">{v}</div>
            <div className="truncate text-xs text-slate-500">{n}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white">
          <h2 className="px-5 py-4 text-sm font-semibold text-ink">{t("Shipments")}</h2>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
            {ship.map((s) => (
              <li key={s.id}><Link to={`/shipments/${s.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                <span className="w-24 font-medium text-ink">{s.id}</span>
                <span className="flex-1 truncate text-slate-600"><Lane from={s.origin} to={s.destination} /></span>
                <StatusBadge status={s.status} />
              </Link></li>
            ))}
            {!ship.length && <li className="px-5 py-8 text-center text-sm text-slate-500">{t("No shipments yet.")}</li>}
          </ul>
        </section>
        <section className="rounded-lg border border-slate-200 bg-white">
          <h2 className="px-5 py-4 text-sm font-semibold text-ink">{t("Invoices")}</h2>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {inv.map((i) => (
              <li key={i.id}><Link to={`/billing/${i.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                <span className="w-28 font-medium text-ink">{i.id}</span>
                <span className="flex-1 text-slate-500">{i.kind === 'credit' ? t('Credit note for {id}', { id: i.originalId }) : t('Due {date}', { date: fmtDate(i.dueAt) })}</span>
                <span className="tabular w-24 text-end text-ink">{fmtMoney(signedTotal(i), i.currency)}</span>
                <InvoiceBadge invoice={i} />
              </Link></li>
            ))}
            {!inv.length && <li className="px-5 py-8 text-center text-sm text-slate-500">{t("No invoices yet.")}</li>}
          </ul>
        </section>
      </div>

      {editing && (
        <Modal title={t('Edit {name}', { name: c.name })} onClose={() => setEditing(false)}>
          <CustomerForm initial={c} onDone={() => setEditing(false)} />
        </Modal>
      )}
    </div>
  )
}
