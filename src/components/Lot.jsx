import { daysUntil } from '../data/inventory.js'
import { fmtDay } from '../data/mock.js'
import { useT } from '../i18n/index.jsx'

// Lot number and expiry, coloured when it is expired or expires within 30 days.
export default function Lot({ lot, expiresOn }) {
  const { t } = useT()
  if (!lot && !expiresOn) return <span className="text-slate-400">—</span>
  const d = expiresOn ? daysUntil(expiresOn) : null
  const tone = d == null ? 'text-slate-500' : d < 0 ? 'font-medium text-rose-700' : d <= 30 ? 'font-medium text-amber-700' : 'text-slate-500'
  return (
    <span className="whitespace-nowrap">
      {lot && <bdi className="font-medium text-ink">{lot}</bdi>}
      {expiresOn && <span className={`block text-xs ${tone}`}>{d < 0 ? t('Expired {date}', { date: fmtDay(expiresOn) }) : t('Expires {date}', { date: fmtDay(expiresOn) })}</span>}
    </span>
  )
}
