import { useEffect, useState } from 'react'
import { Zap } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { whatsappStatus } from '../data/backend.js'
import { DEFAULT_AUTO, dueForConfirm } from '../../supabase/functions/_shared/whatsapp.js'
import { useT } from '../i18n/index.jsx'

const input = 'mt-1 block w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none'

function AutoSettings() {
  const { t } = useT()
  const { organization, saveOrganization } = useData()
  const o = { ...DEFAULT_AUTO, ...organization }
  const [f, setF] = useState({ auto: o.whatsappAuto, time: o.whatsappSendTime, hours: String(o.whatsappReminderHours), template: o.whatsappTemplate, language: o.whatsappLanguage })
  const [saved, setSaved] = useState(false)
  const set = (k) => (e) => { setSaved(false); setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }) }
  return (
    <form aria-label={t('Automatic sending settings')} className="mt-3 space-y-3 border-t border-slate-100 pt-3"
      onSubmit={async (e) => {
        e.preventDefault()
        setSaved(await saveOrganization({
          whatsappAuto: f.auto, whatsappSendTime: f.time, whatsappReminderHours: Number(f.hours),
          whatsappTemplate: f.template.trim() || DEFAULT_AUTO.whatsappTemplate, whatsappLanguage: f.language,
        }) !== false)
      }}>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={f.auto} onChange={set('auto')} className="h-4 w-4 rounded border-slate-300" />
        {t('Send automatically every evening for the next day')}
      </label>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="block text-xs font-medium text-slate-600">{t('Send at')}
          <input type="time" className={input} value={f.time} onChange={set('time')} min="09:00" max="20:59" required />
        </label>
        <label className="block text-xs font-medium text-slate-600">{t('Reminder without an answer')}
          <select className={input} value={f.hours} onChange={set('hours')}>
            <option value="0">{t('No reminder')}</option>
            {[2, 3, 4, 6, 12].map((h) => <option key={h} value={h}>{t('After {n} hours', { n: h })}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-600">{t('Message template name')}
          <input className={input} dir="ltr" value={f.template} onChange={set('template')} pattern="[a-z0-9_]+" />
        </label>
        <label className="block text-xs font-medium text-slate-600">{t('Template language')}
          <select className={input} value={f.language} onChange={set('language')}>
            <option value="ar">العربية (ar)</option>
            <option value="en">English (en)</option>
            <option value="en_US">English US (en_US)</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500">{t('No automatic messages are sent between 21:00 and 09:00 (Riyadh time). Each customer gets one message and at most one reminder.')}</p>
      <div className="flex items-center gap-3">
        <button className="rounded-md bg-ink px-3 py-2 text-sm font-medium text-white hover:opacity-90">{t('Save settings')}</button>
        {saved && <span className="text-sm text-emerald-700">{t('Saved')}</span>}
      </div>
    </form>
  )
}

// Automatic sending through WhatsApp Business (Edge Function whatsapp-send), with replies and problems.
export default function WhatsAppAuto({ city, day, stops }) {
  const { t } = useT()
  const { user } = useAuth()
  const { deliveries, whatsappMessages, sendWhatsApp } = useData()
  const [wa, setWa] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let live = true
    whatsappStatus().then((s) => live && setWa(s))
    return () => { live = false }
  }, [])
  const unsent = dueForConfirm(deliveries, { day, city }).length
  const ids = new Set(stops.map((d) => d.id))
  const byId = new Map(deliveries.map((d) => [d.id, d]))
  const notes = whatsappMessages.filter((m) => ids.has(m.deliveryId) && (m.kind === 'reply' || m.status === 'failed')).slice(0, 8)
  const state = wa == null ? t('Checking…') : wa.demo ? t('Demo: messages are not really sent') : wa.configured ? t('Connected to WhatsApp Business') : t('Not set up yet')

  return (
    <div aria-label={t('Automatic sending')} role="group" className="mt-4 rounded-md border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
          <Zap size={16} className="text-emerald-600" /> {t('Automatic sending')}
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${wa?.configured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{state}</span>
        </div>
        <div className="flex gap-2">
          {user?.role === 'admin' && (
            <button type="button" onClick={() => setOpen(!open)} className="rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              {open ? t('Hide settings') : t('Settings')}
            </button>
          )}
          <button type="button" disabled={!wa?.configured || !unsent || busy}
            onClick={async () => { setBusy(true); setResult(await sendWhatsApp({ city, day })); setBusy(false) }}
            className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-40">
            {busy ? t('Sending…') : t('Send now ({n})', { n: unsent })}
          </button>
        </div>
      </div>
      {result && (
        <p aria-live="polite" className="mt-2 text-sm text-slate-700">
          {t('Sent {sent}, reminders {reminders}, not sent {failed}', result)}
          {result.errors?.length > 0 && <span className="text-rose-700" dir="ltr"> · {result.errors.join(' · ')}</span>}
        </p>
      )}
      {wa && !wa.configured && !wa.demo && (
        <p className="mt-2 text-xs text-slate-500">
          {t('To send by itself, connect a WhatsApp Business number to the Edge Function (see docs/WHATSAPP_SETUP.md). Until then, use WhatsApp messages above.')}
          {wa.error && <span className="text-rose-700"> ({t(wa.error)})</span>}
        </p>
      )}
      {notes.length > 0 && (
        <ul aria-label={t('Replies and problems')} className="mt-3 divide-y divide-slate-100 rounded-md bg-slate-50 text-sm">
          {notes.map((m) => (
            <li key={m.id} className="px-3 py-2">
              <span className="font-medium text-ink"><bdi>{byId.get(m.deliveryId)?.recipient || m.toPhone}</bdi></span>
              <span className="text-xs text-slate-500"> · {m.deliveryId}</span>
              {m.kind === 'reply'
                ? <p className="text-slate-700"><bdi>{m.body}</bdi></p>
                : <p className="text-rose-700">{t('Not delivered by WhatsApp')}{m.error && <span dir="ltr">: {m.error}</span>}</p>}
            </li>
          ))}
        </ul>
      )}
      {open && <AutoSettings />}
    </div>
  )
}
