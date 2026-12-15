import { useT } from '../i18n/index.jsx'

const style = {
  Expected: 'bg-sky-50 text-sky-700',
  Receiving: 'bg-amber-50 text-amber-800',
  Completed: 'bg-emerald-50 text-emerald-700',
  Cancelled: 'bg-slate-100 text-slate-500',
}

export default function ReceiptBadge({ status }) {
  const { t } = useT()
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${style[status]}`}>{t(`receipt:${status}`)}</span>
}
