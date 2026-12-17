import { useT } from '../i18n/index.jsx'

const EASE_TONE = { easy: 'bg-emerald-50 text-emerald-700', normal: 'bg-amber-50 text-amber-800', hard: 'bg-rose-50 text-rose-700' }

export function EaseBadge({ ease }) {
  const { t } = useT()
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${EASE_TONE[ease]}`}>{t(`ease:${ease}`)}</span>
}

export function DeliveryBadge({ delivery }) {
  const { t } = useT()
  const s = delivery.status
  const rescheduled = s === 'Pending' && (delivery.attempts || []).length > 0
  const cls = { Pending: 'bg-slate-100 text-slate-700', Assigned: 'bg-sky-50 text-sky-700', NoAnswer: 'bg-amber-50 text-amber-800', Delivered: 'bg-emerald-50 text-emerald-700', Cancelled: 'bg-slate-100 text-slate-500' }[s]
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${rescheduled ? 'bg-violet-50 text-violet-700' : cls}`}>{rescheduled ? t('delivery:Rescheduled') : t(`delivery:${s}`)}</span>
}

// The customer's answer to the confirmation message.
export function ConfirmBadge({ delivery }) {
  const { t } = useT()
  const c = delivery.confirmStatus
  if (!c) return <span className="text-xs text-slate-400">{t('confirm:none')}</span>
  const cls = { sent: 'bg-slate-100 text-slate-600', confirmed: 'bg-emerald-50 text-emerald-700', postponed: 'bg-violet-50 text-violet-700' }[c]
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {t(`confirm:${c}`)}{c === 'confirmed' && delivery.timeWindow && ` · ${t(`window:${delivery.timeWindow}`)}`}
    </span>
  )
}

// What WhatsApp says about the last message to this stop: sent, delivered, read or failed.
export function WhatsAppBadge({ message }) {
  const { t } = useT()
  if (!message || message.kind === 'reply') return null
  const cls = { sent: 'text-slate-500', delivered: 'text-slate-600', read: 'text-sky-700', failed: 'text-rose-700' }[message.status] || 'text-slate-500'
  return <span className={`ms-1 text-xs ${cls}`}>{t(`wa:${message.status}`)}</span>
}
