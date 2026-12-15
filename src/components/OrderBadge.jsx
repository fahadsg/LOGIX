import { useT } from '../i18n/index.jsx'

const style = {
  Open: 'bg-sky-50 text-sky-700',
  Picking: 'bg-amber-50 text-amber-800',
  Shipped: 'bg-emerald-50 text-emerald-700',
  Cancelled: 'bg-slate-100 text-slate-500',
}

export default function OrderBadge({ status }) {
  const { t } = useT()
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${style[status]}`}>{t(`order:${status}`)}</span>
}
