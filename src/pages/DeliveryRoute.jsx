import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, PhoneOff, Phone, Printer } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { todayStr } from '../data/inventory.js'
import { districtProfiles, routeTimes, settingsOf, clockAt, minutesAfterStart, withWindow } from '../data/lastmile.js'
import { fmtDateTime } from '../data/mock.js'
import { DeliveryBadge, ConfirmBadge } from '../components/DeliveryBadge.jsx'
import { useDistrictName } from '../i18n/useDistrictName.js'
import { useT } from '../i18n/index.jsx'

// The driver's sheet for the day: stops in order with an estimated time, and the result at each door.
export default function DeliveryRoute() {
  const { t } = useT()
  const { driverId } = useParams()
  const [params] = useSearchParams()
  const city = params.get('city') || 'Riyadh'
  const day = params.get('day') || todayStr()
  const { deliveries, districts, drivers, deliveryResult, organization } = useData()
  const dn = useDistrictName()
  const settings = settingsOf(organization)
  const [notice, setNotice] = useState(null)
  const [now, setNow] = useState(() => new Date())
  const driver = drivers.find((d) => d.id === driverId)
  const districtOf = new Map(districts.map((d) => [d.id, d]))
  const profiles = useMemo(() => districtProfiles(districts, deliveries, city), [districts, deliveries, city])

  const stops = deliveries.filter((d) => d.driverId === driverId && d.day === day && d.city === city && d.status !== 'Cancelled')
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
  const open = stops.filter((d) => d.status !== 'Delivered')
  const done = stops.filter((d) => d.status === 'Delivered')
  const notBefore = (d) => (d.nextAttemptAt ? minutesAfterStart(new Date(d.nextAttemptAt), settings.startTime) : null)
  const isToday = day === todayStr()
  const nowMin = isToday ? Math.max(0, minutesAfterStart(now, settings.startTime)) : 0
  const lastDone = [...done].sort((a, b) => (a.deliveredAt || '').localeCompare(b.deliveredAt || '')).at(-1)
  const times = routeTimes(city, open.map((d) => withWindow({ districtId: d.districtId, timeWindow: d.timeWindow, notBefore: notBefore(d), secondVisit: d.status === 'NoAnswer' }, settings)), profiles,
    isToday && lastDone ? { from: lastDone.districtId, start: nowMin } : { start: isToday ? nowMin : 0 })

  const act = async (d, result) => {
    const r = await deliveryResult(d.id, result)
    setNow(new Date())
    if (r === 'retry') setNotice({ tone: 'warn', text: t('No answer at {id}: back on the route after {time}.', { id: d.id, time: new Date(new Date().getTime() + settings.retryMinutes * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) })
    else if (r === 'tomorrow') setNotice({ tone: 'bad', text: t('No answer at {id}: moved to the next day.', { id: d.id }) })
    else if (r === 'delivered') setNotice({ tone: 'ok', text: t('{id} delivered.', { id: d.id }) })
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link to={`/deliveries?city=${city}&day=${day}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={16} className="rtl:rotate-180" /> {t('Last-mile delivery')}</Link>
        <button onClick={() => window.print()} className="ms-auto inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><Printer size={14} /> {t('Print')}</button>
      </div>
      <div>
        <h1 className="text-xl font-semibold text-ink">{t('Route of {name}', { name: driver?.name || driverId })}</h1>
        <p className="text-sm text-slate-500">{t(city)} · {day} · {t('{done} of {n} delivered', { done: done.length, n: stops.length })}
          {open.length > 0 && <> · {t('finishes about {time}', { time: clockAt(times.driving, settings.startTime) })}</>}</p>
      </div>
      {notice && <div role="status" className={`rounded-md px-4 py-2.5 text-sm ${{ ok: 'bg-emerald-50 text-emerald-800', warn: 'bg-amber-50 text-amber-900', bad: 'bg-rose-50 text-rose-800' }[notice.tone]}`}>{notice.text}</div>}

      <ol aria-label={t('Stops')} className="space-y-3">
        {open.map((d, i) => {
          const due = d.status === 'NoAnswer' && d.nextAttemptAt
          const waitUntil = due && new Date(d.nextAttemptAt) > now
          return (
            <li key={d.id} aria-label={d.id} className={`rounded-lg border bg-white p-4 ${d.status === 'NoAnswer' ? 'border-amber-300' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-start gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{dn(districtOf.get(d.districtId))}</span>
                    <DeliveryBadge delivery={d} />
                    <span className="tabular text-xs text-slate-500">{t('about {time}', { time: clockAt(times.eta[i], settings.startTime) })}</span>
                  </div>
                  <div className="mt-1 text-sm text-slate-700"><bdi>{d.recipient}</bdi> · <bdi>{d.address}</bdi></div>
                  <div className="mt-0.5 text-xs text-slate-500">{d.id} · {d.shipmentId || d.reference}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <ConfirmBadge delivery={d} />
                    {d.customerNote && <span className="text-xs text-slate-600">“<bdi>{d.customerNote}</bdi>”</span>}
                    {d.locationLat != null && <a href={`https://maps.google.com/?q=${d.locationLat},${d.locationLng}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand-700 hover:underline">{t('Customer location')}</a>}
                  </div>
                  {due && <div className="mt-1 text-xs font-medium text-amber-800">{waitUntil ? t('Second visit after {time}', { time: new Date(d.nextAttemptAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : t('Second visit due now')}</div>}
                  {(d.attempts || []).length > 0 && (
                    <ul className="mt-1 text-xs text-slate-500">
                      {d.attempts.map((a) => <li key={a.at}>{fmtDateTime(a.at)} · {t(`attempt:${a.result}`)}</li>)}
                    </ul>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 print:hidden">
                {d.phone && <a href={`tel:${d.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><Phone size={14} /> {t('Call')}</a>}
                <button onClick={() => act(d, 'no_answer')} className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100">
                  <PhoneOff size={14} /> {t('No answer')}
                </button>
                <button onClick={() => act(d, 'delivered')} className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
                  <Check size={14} /> {t('Delivered')}
                </button>
              </div>
            </li>
          )
        })}
        {!open.length && <li className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{stops.length ? t('All stops are done.') : t('No stops on this route.')}</li>}
      </ol>

      {done.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <h2 className="px-4 pt-3 text-sm font-semibold text-ink">{t('Delivered')}</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {done.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2">
                <span className="font-medium text-ink">{d.id}</span>
                <span className="flex-1 text-slate-600">{dn(districtOf.get(d.districtId))} · <bdi>{d.recipient}</bdi></span>
                <span className="text-xs text-slate-500">{fmtDateTime(d.deliveredAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
