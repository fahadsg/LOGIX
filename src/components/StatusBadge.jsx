import { useT } from '../i18n/index.jsx'
const styles = {
  Pending: 'bg-slate-100 text-slate-700',
  'Picked up': 'bg-sky-50 text-sky-700',
  'In transit': 'bg-indigo-50 text-indigo-700',
  'Out for delivery': 'bg-amber-50 text-amber-800',
  Delivered: 'bg-emerald-50 text-emerald-700',
  Delayed: 'bg-rose-50 text-rose-700',
}

export default function StatusBadge({ status }) {
  const { t } = useT()
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}>
      {t(status)}
    </span>
  )
}
