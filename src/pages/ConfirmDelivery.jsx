import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, MapPin, CalendarClock, Package } from 'lucide-react'
import { loadByToken, confirmByToken, postponeByToken } from '../data/confirm.js'
import { WINDOWS, windowsFor, localDay } from '../data/lastmile.js'
import { fmtDay } from '../data/mock.js'
import LangToggle from '../components/LangToggle.jsx'
import { useT } from '../i18n/index.jsx'

const input = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

// Public page for the person receiving a delivery: confirm the address and a time, or choose another day.
export default function ConfirmDelivery() {
  const { t, lang } = useT()
  const { token } = useParams()
  const [state, setState] = useState({ loading: true, info: null, error: null })
  const [f, setF] = useState({ address: '', note: '', timeWindow: '', lat: null, lng: null })
  const [mode, setMode] = useState('confirm')
  const [day, setDay] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const [locating, setLocating] = useState('')

  useEffect(() => {
    let live = true
    loadByToken(token)
      .then((info) => {
        if (!live) return
        setState({ loading: false, info, error: null })
        if (info) setF((x) => ({ ...x, address: info.address || '', note: info.note || '', timeWindow: info.timeWindow || '' }))
      })
      .catch((e) => live && setState({ loading: false, info: null, error: e.message }))
    return () => { live = false }
  }, [token])

  const { info } = state
  const shell = (body) => (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-md">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-sm font-semibold text-ink"><bdi>{info?.company || t('Shipline')}</bdi></div>
          <LangToggle />
        </div>
        {body}
      </div>
    </div>
  )
  if (state.loading) return shell(<p className="py-16 text-center text-sm text-slate-500">{t('Loading…')}</p>)
  if (!info) return shell(<div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{state.error || t('This link is no longer valid.')}</div>)
  const closed = !['Pending', 'Assigned', 'NoAnswer'].includes(info.status)
  if (closed) return shell(<div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{info.status === 'Delivered' ? t('This shipment has been delivered. Thank you.') : t('This link is no longer valid.')}</div>)
  if (done) {
    return shell(
      <div className="rounded-lg border border-emerald-200 bg-white p-6 text-center">
        <CheckCircle2 className="mx-auto text-emerald-600" size={40} />
        <p className="mt-3 text-base font-medium text-ink">{done}</p>
        <p className="mt-1 text-sm text-slate-500">{t('You can open this link again to change your answer.')}</p>
      </div>,
    )
  }

  const windows = windowsFor({ startTime: info.startTime, shiftMinutes: info.shiftMinutes })
  const district = lang === 'ar' ? info.districtAr || info.district : info.district
  const days = Array.from({ length: 7 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() + i + 1); return localDay(x.toISOString()) })
  const locate = () => {
    if (!navigator.geolocation) return setLocating(t('Location is not available on this device.'))
    setLocating(t('Finding your location…'))
    navigator.geolocation.getCurrentPosition(
      (p) => { setF((x) => ({ ...x, lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) })); setLocating(t('Location received.')) },
      () => setLocating(t('Could not get your location. Please write the address.')),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'confirm') {
        await confirmByToken(token, f)
        setDone(t('Thank you. Your delivery is confirmed.'))
      } else {
        await postponeByToken(token, day)
        setDone(t('Thank you. We will deliver on {day}.', { day: fmtDay(day) }))
      }
    } catch (err) {
      setState((s) => ({ ...s, error: t(err.message) }))
    } finally {
      setBusy(false)
    }
  }

  return shell(
    <form onSubmit={submit} className="space-y-4">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <Package className="mt-0.5 shrink-0 text-brand-600" size={20} />
          <div>
            <h1 className="text-lg font-semibold text-ink">{t('Confirm your delivery')}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {t('Shipment {ref}', { ref: info.reference })}{info.store && <> · <bdi>{info.store}</bdi></>}
            </p>
            {info.day && <p className="text-sm text-slate-600">{t('Delivery day: {day}', { day: fmtDay(info.day) })}</p>}
            <p className="text-sm text-slate-600">{[district, t(info.city)].filter(Boolean).join(t(', '))}</p>
          </div>
        </div>
      </section>

      <div className="flex gap-1 rounded-md border border-slate-200 bg-white p-1">
        {[['confirm', 'Confirm'], ['postpone', 'Another day']].map(([k, l]) => (
          <button type="button" key={k} onClick={() => setMode(k)}
            className={`flex-1 rounded px-3 py-2 text-sm font-medium ${mode === k ? 'bg-ink text-white' : 'text-slate-600'}`}>{t(l)}</button>
        ))}
      </div>

      {mode === 'confirm' ? (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <label className="block text-sm font-medium text-slate-700">{t('Address')}
            <textarea rows={2} className={input} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} required />
          </label>
          <div>
            <button type="button" onClick={locate} className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <MapPin size={16} /> {t('Share my location')}
            </button>
            {locating && <p className="mt-1 text-xs text-slate-500">{locating}</p>}
          </div>
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">{t('When suits you?')}</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[...windows, 'any'].map((w) => (
                <label key={w} className={`cursor-pointer rounded-md border px-3 py-2.5 text-sm ${f.timeWindow === w ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-700'}`}>
                  <input type="radio" name="window" value={w} checked={f.timeWindow === w} onChange={() => setF({ ...f, timeWindow: w })} className="sr-only" />
                  <span className="block font-medium">{t(`window:${w}`)}</span>
                  {WINDOWS[w] && <span className="block text-xs text-slate-500" dir="ltr">{WINDOWS[w][0]} – {WINDOWS[w][1]}</span>}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium text-slate-700">{t('Note for the driver (optional)')}
            <input className={input} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t('Building, floor, gate…')} />
          </label>
          <button disabled={busy || !f.timeWindow || !f.address.trim()} className="w-full rounded-md bg-brand-600 px-4 py-3 text-base font-medium text-white hover:bg-brand-700 disabled:opacity-40">
            {t('Confirm delivery')}
          </button>
        </section>
      ) : (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <p className="flex items-center gap-2 text-sm text-slate-600"><CalendarClock size={16} /> {t('Choose a day when someone can receive the shipment.')}</p>
          <div className="grid grid-cols-2 gap-2">
            {days.map((d) => (
              <label key={d} className={`cursor-pointer rounded-md border px-3 py-2.5 text-sm ${day === d ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-700'}`}>
                <input type="radio" name="day" value={d} checked={day === d} onChange={() => setDay(d)} className="sr-only" />
                {new Date(`${d}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}
              </label>
            ))}
          </div>
          <button disabled={busy || !day} className="w-full rounded-md bg-brand-600 px-4 py-3 text-base font-medium text-white hover:bg-brand-700 disabled:opacity-40">
            {t('Deliver on this day')}
          </button>
        </section>
      )}
      {state.error && <p role="alert" className="text-sm text-rose-700">{state.error}</p>}
    </form>,
  )
}
