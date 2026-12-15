import { isOverdue } from '../data/mock.js'
import { useT } from '../i18n/index.jsx'

export default function InvoiceBadge({ invoice }) {
  const { t } = useT()
  const [label, cls] = invoice.kind === 'credit' ? ['Credit note', 'bg-slate-100 text-slate-700']
    : invoice.status === 'Credited' ? ['Credited', 'bg-slate-100 text-slate-500']
    : invoice.status === 'Paid'
    ? ['Paid', 'bg-emerald-50 text-emerald-700']
    : isOverdue(invoice) ? ['Overdue', 'bg-rose-50 text-rose-700'] : ['Unpaid', 'bg-amber-50 text-amber-800']
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{t(label)}</span>
}
