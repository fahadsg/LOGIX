import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Route as RouteIcon, Plus, MapPinned, MessageCircle } from 'lucide-react'
import { MapContainer, TileLayer, CircleMarker, Tooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { todayStr } from '../data/inventory.js'
import {
  LASTMILE_CITIES, DEPOTS, ACCESS, districtProfiles, routeTimes, settingsOf, clockAt, compassOf, bearing, OPEN_DELIVERY, minutesAfterStart, nextDay, confirmMessage, waLink, waNumber,
} from '../data/lastmile.js'
import Modal from '../components/Modal.jsx'
import { EaseBadge, DeliveryBadge, ConfirmBadge, WhatsAppBadge } from '../components/DeliveryBadge.jsx'
import WhatsAppAuto from '../components/WhatsAppAuto.jsx'
import { fmtDay } from '../data/mock.js'
import { useDistrictName } from '../i18n/useDistrictName.js'
import { useT } from '../i18n/index.jsx'

const EASE_COLOR = { easy: '#059669', normal: '#d97706', hard: '#e11d48' }
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`)

const field = 'mt-1 block w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none'

// A stop typed in by hand (no shipment in the portal), or the recipient details of an existing stop.
function StopForm({ city, day, stop, onDone }) {
  const { t } = useT()
  const { customers, districts, addDeliveries, updateDelivery } = useData()
  const dn = useDistrictName()
  const [f, setF] = useState({
    recipient: stop?.recipient || '', phone: stop?.phone || '', address: stop?.address || '', districtId: stop?.districtId || '',
    reference: '', customerId: customers[0]?.id || '',
  })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const badPhone = f.phone.trim() && !waNumber(f.phone)
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault()
      const base = { recipient: f.recipient.trim(), phone: f.phone.trim(), address: f.address.trim(), districtId: f.districtId || null }
      const ok = stop ? await updateDelivery(stop.id, base)
        : await addDeliveries([{ ...base, city, day, customerId: f.customerId, reference: f.reference.trim() || null }])
      if (ok !== false) onDone()
    }}>
      <label className="block text-sm font-medium text-slate-700">{t('Recipient name')}
        <input className={field} value={f.recipient} onChange={set('recipient')} required />
      </label>
      <label className="block text-sm font-medium text-slate-700">{t('Mobile number')}
        <input className={field} dir="ltr" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="05xxxxxxxx" />
        {badPhone && <span className="mt-1 block text-xs text-rose-700">{t('Check the phone number')}</span>}
      </label>
      <label className="block text-sm font-medium text-slate-700">{t('Address')}
        <input className={field} value={f.address} onChange={set('address')} />
      </label>
      <label className="block text-sm font-medium text-slate-700">{t('District')}
        <select className={field} value={f.districtId} onChange={set('districtId')}>
          <option value="">{t('District…')}</option>
          {districts.filter((d) => d.city === city).map((d) => <option key={d.id} value={d.id}>{dn(d)}</option>)}
        </select>
      </label>
      {!stop && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">{t('Customer (sender)')}
            <select className={field} value={f.customerId} onChange={set('customerId')} required>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">{t('Parcel reference (optional)')}
            <input className={field} dir="ltr" value={f.reference} onChange={set('reference')} />
          </label>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t('Cancel')}</button>
        <button disabled={badPhone || !f.recipient.trim() || (!stop && !f.customerId)} className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">
          {stop ? t('Save') : t('Add stop')}
        </button>
      </div>
    </form>
  )
}

function AddShipments({ city, onDone }) {
  const { t } = useT()
  const { shipments, deliveries, districts, addDeliveries, orders } = useData()
  const dn = useDistrictName()
  const taken = new Set(deliveries.filter((d) => d.status !== 'Cancelled' && d.shipmentId).map((d) => d.shipmentId))
  const list = shipments.filter((s) => s.destination === city && ['In transit', 'Out for delivery', 'Delayed', 'Picked up'].includes(s.status) && !taken.has(s.id))
  const cityDistricts = districts.filter((d) => d.city === city)
  const [pick, setPick] = useState({})
  const orderOf = (sid) => orders.find((o) => o.shipmentId === sid)
  const chosen = Object.entries(pick).filter(([, v]) => v.on)
  return (
    <div className="space-y-4">
      {!list.length && <p className="text-sm text-slate-500">{t('No shipments are on their way to {city}.', { city: t(city) })}</p>}
      {list.length > 0 && (
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
          {list.map((s) => {
            const v = pick[s.id] || {}
            const o = orderOf(s.id)
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <label className="flex flex-1 items-center gap-2">
                  <input type="checkbox" checked={!!v.on} onChange={(e) => setPick({ ...pick, [s.id]: { ...v, on: e.target.checked } })} aria-label={t('Select {id}', { id: s.id })} />
                  <span className="font-medium text-ink">{s.id}</span>
                  <span className="text-slate-500"><bdi>{s.customer}</bdi>{o && ` · ${o.id}`}</span>
                </label>
                <select value={v.districtId || ''} onChange={(e) => setPick({ ...pick, [s.id]: { ...v, on: true, districtId: e.target.value } })}
                  aria-label={t('District for {id}', { id: s.id })} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
                  <option value="">{t('District…')}</option>
                  {cityDistricts.map((d) => <option key={d.id} value={d.id}>{dn(d)}</option>)}
                </select>
                {v.on && (
                  <div className="grid w-full gap-2 sm:grid-cols-3">
                    <input aria-label={t('Recipient for {id}', { id: s.id })} placeholder={t('Recipient name')} value={v.recipient ?? ''}
                      onChange={(e) => setPick({ ...pick, [s.id]: { ...v, recipient: e.target.value } })} className="rounded-md border border-slate-200 px-2 py-1 text-sm" />
                    <input aria-label={t('Mobile for {id}', { id: s.id })} placeholder="05xxxxxxxx" dir="ltr" inputMode="tel" value={v.phone ?? ''}
                      onChange={(e) => setPick({ ...pick, [s.id]: { ...v, phone: e.target.value } })} className="rounded-md border border-slate-200 px-2 py-1 text-sm" />
                    <input aria-label={t('Address for {id}', { id: s.id })} placeholder={t('Address')} value={v.address ?? (o?.shipTo || '')}
                      onChange={(e) => setPick({ ...pick, [s.id]: { ...v, address: e.target.value } })} className="rounded-md border border-slate-200 px-2 py-1 text-sm" />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t('Cancel')}</button>
        <button disabled={!chosen.length} onClick={async () => {
          const items = chosen.map(([sid, v]) => {
            const s = shipments.find((x) => x.id === sid)
            return {
              shipmentId: sid, customerId: s.customerId, city, districtId: v.districtId || null, recipient: v.recipient?.trim() || s.customer,
              phone: v.phone?.trim() || '', address: (v.address ?? orderOf(sid)?.shipTo ?? '').trim(),
            }
          })
          if (await addDeliveries(items)) onDone()
        }} className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">
          {t('Add {n} stops', { n: chosen.length })}
        </button>
      </div>
    </div>
  )
}

function DistrictMap({ city, profiles, openBy }) {
  const dn = useDistrictName()
  const { t } = useT()
  return (
    <div className="h-80 overflow-hidden rounded-lg border border-slate-200 bg-white">
      <MapContainer key={city} center={DEPOTS[city]} zoom={11} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <CircleMarker center={DEPOTS[city]} radius={8} pathOptions={{ color: '#0f172a', fillColor: '#fff', fillOpacity: 1, weight: 3 }}>
          <Tooltip>{t('Warehouse')}</Tooltip>
        </CircleMarker>
        {profiles.map((p) => (
          <CircleMarker key={p.district.id} center={[p.district.lat, p.district.lng]} radius={6 + Math.min(openBy.get(p.district.id) || 0, 10)}
            pathOptions={{ color: EASE_COLOR[p.ease], fillColor: EASE_COLOR[p.ease], fillOpacity: 0.45, weight: 2 }}>
            <Tooltip>{dn(p.district)} · {t(`ease:${p.ease}`)} · {t('{n} open stops', { n: openBy.get(p.district.id) || 0 })}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  )
}

function Districts({ city }) {
  const { t } = useT()
  const { districts, deliveries, saveDistrict, addStandardDistricts, organization, saveOrganization } = useData()
  const { user } = useAuth()
  const dn = useDistrictName()
  const profiles = useMemo(() => districtProfiles(districts, deliveries, city), [districts, deliveries, city])
  const openBy = new Map()
  for (const d of deliveries) if (d.city === city && OPEN_DELIVERY.includes(d.status)) openBy.set(d.districtId, (openBy.get(d.districtId) || 0) + 1)
  const rows = [...profiles].sort((a, b) => a.score - b.score)
  const settings = settingsOf(organization)
  const [f, setF] = useState({ retry: settings.retryMinutes, max: settings.maxAttempts, shift: settings.shiftMinutes / 60, start: settings.startTime })
  const [saved, setSaved] = useState(false)
  const admin = can(user, 'settings')

  if (!profiles.length) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        <p>{t('No districts for {city} yet.', { city: t(city) })}</p>
        <button onClick={addStandardDistricts} className="mt-3 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{t('Add the districts of Riyadh, Jeddah and Dammam')}</button>
      </div>
    )
  }
  return (
    <div className="space-y-5">
      <DistrictMap city={city} profiles={profiles} openBy={openBy} />
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table aria-label={t('Districts')} className="w-full min-w-[820px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {['District', 'Ease', 'From the warehouse', 'Access', 'First-visit success', 'No answer', 'Minutes per delivery', 'Open stops'].map((h, i) =>
                <th key={h} className={`px-4 py-3 font-medium ${i >= 4 ? 'text-end' : 'text-start'}`}>{t(h)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((p) => (
              <tr key={p.district.id}>
                <td className="px-4 py-2.5 font-medium text-ink">{dn(p.district)}</td>
                <td className="px-4 py-2.5"><EaseBadge ease={p.ease} /></td>
                <td className="tabular px-4 py-2.5 text-slate-600">{t('{n} min', { n: Math.round(p.drive) })} · {t(`dir:${compassOf(p.bearing)}`)}</td>
                <td className="px-4 py-2.5">
                  <select value={p.district.access} onChange={(e) => saveDistrict(p.district.id, { access: e.target.value })} aria-label={t('Access for {name}', { name: dn(p.district) })}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
                    {ACCESS.map((a) => <option key={a} value={a}>{t(`access:${a}`)}</option>)}
                  </select>
                </td>
                <td className="tabular px-4 py-2.5 text-end text-slate-600">{pct(p.firstTime)}</td>
                <td className={`tabular px-4 py-2.5 text-end ${p.noAnswer >= 0.2 ? 'font-medium text-rose-700' : 'text-slate-600'}`}>{pct(p.noAnswer)}</td>
                <td className="tabular px-4 py-2.5 text-end text-slate-600">{p.score.toFixed(1)}</td>
                <td className="tabular px-4 py-2.5 text-end text-ink">{openBy.get(p.district.id) || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-4 py-3 text-xs text-slate-500">{t('Ease compares districts within the city: the expected minutes for each delivery, counting the stop, access, the chance nobody answers (and the second visit) and a share of the drive from the warehouse.')}</p>
      </div>

      {admin && (
        <form onSubmit={async (e) => {
          e.preventDefault()
          setSaved(await saveOrganization({ deliveryRetryMinutes: Number(f.retry), deliveryMaxAttempts: Number(f.max), deliveryShiftMinutes: Math.round(Number(f.shift) * 60), deliveryStartTime: f.start }))
        }} className="max-w-2xl rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-ink">{t('Delivery settings')}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            {[['retry', 'Wait before a second visit (minutes)', 30, 600], ['max', 'Visits per day', 1, 3], ['shift', 'Driver shift (hours)', 2, 14]].map(([k, label, min, max]) => (
              <label key={k} className="block text-sm font-medium text-slate-700">{t(label)}
                <input type="number" min={min} max={max} step="1" value={f[k]} onChange={(e) => { setSaved(false); setF({ ...f, [k]: e.target.value }) }}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm" />
              </label>
            ))}
            <label className="block text-sm font-medium text-slate-700">{t('Shift starts')}
              <input type="time" value={f.start} onChange={(e) => { setSaved(false); setF({ ...f, start: e.target.value }) }} className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="mt-4 flex items-center justify-end gap-3">
            {saved && <span className="text-xs text-emerald-700">{t('Saved')}</span>}
            <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{t('Save settings')}</button>
          </div>
        </form>
      )}
    </div>
  )
}

// WhatsApp confirmations: each customer gets a private link to confirm the address and a time, or move the day.
function Confirmations({ city, day }) {
  const { t } = useT()
  const { deliveries, customers, organization, prepareConfirmations, refreshDeliveries } = useData()
  const [list, setList] = useState(null)
  const [opened, setOpened] = useState(() => new Set())
  const [copied, setCopied] = useState(null)
  const mine = deliveries.filter((d) => d.city === city && OPEN_DELIVERY.includes(d.status) && (d.day === day || (!d.day && d.status === 'Pending')))
  const postponed = deliveries.filter((d) => d.city === city && d.confirmStatus === 'postponed' && d.status === 'Pending' && d.day > day).length
  const n = (c) => mine.filter((d) => d.confirmStatus === c).length
  const noPhone = mine.filter((d) => !d.phone).length
  const toSend = mine.filter((d) => d.phone && !['confirmed', 'postponed'].includes(d.confirmStatus)).length
  const company = organization.name || organization.legalName
  const message = (d, token) => confirmMessage({
    recipient: d.recipient, company, store: customers.find((c) => c.id === d.customerId)?.name,
    reference: d.shipmentId || d.reference, day: d.day ? fmtDay(d.day) : 'قريباً', link: `${window.location.origin}/c/${token}`,
  })
  return (
    <section aria-label={t('Customer confirmations')} className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">{t('Customer confirmations')}</h2>
          <p className="mt-1 text-xs text-slate-500">{t('Send each customer a WhatsApp message (best the evening before) to confirm the address and choose a time, or move the delivery to another day. Answers update the routes; the driver is not involved.')}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={refreshDeliveries} className="rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t('Refresh answers')}</button>
          <button disabled={!toSend} onClick={async () => setList(await prepareConfirmations({ city, day }))}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-40">
            <MessageCircle size={16} /> {t('WhatsApp messages ({n})', { n: toSend })}
          </button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="text-emerald-700">{t('{n} confirmed', { n: n('confirmed') })}</span>
        <span className="text-slate-600">{t('{n} waiting for an answer', { n: n('sent') })}</span>
        <span className="text-violet-700">{t('{n} moved to another day', { n: postponed })}</span>
        <span className="text-slate-500">{t('{n} not sent', { n: mine.filter((d) => !d.confirmStatus).length })}</span>
        {noPhone > 0 && <span className="text-rose-700">{t('{n} without a phone number', { n: noPhone })}</span>}
      </div>
      <WhatsAppAuto city={city} day={day} stops={mine} />
      {list && (
        <Modal title={t('WhatsApp messages')} onClose={() => setList(null)}>
          <p className="mb-3 text-xs text-slate-500">{t('Open each chat and press send. Automatic sending comes with a WhatsApp Business account.')}</p>
          <ul aria-label={t('Messages to send')} className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
            {list.map(({ delivery: d, token }) => {
              const text = message(d, token)
              const href = waLink(d.phone, text)
              return (
                <li key={d.id} aria-label={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-ink"><bdi>{d.recipient}</bdi></div>
                    <div className="text-xs text-slate-500" dir="ltr">{d.phone} · {d.id}</div>
                  </div>
                  {href
                    ? <a href={href} target="_blank" rel="noreferrer" onClick={() => setOpened(new Set([...opened, d.id]))}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium ${opened.has(d.id) ? 'bg-slate-100 text-slate-600' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
                        {opened.has(d.id) ? t('Opened') : t('Open WhatsApp')}
                      </a>
                    : <span className="text-xs text-rose-700">{t('Check the phone number')}</span>}
                  <button type="button" onClick={async () => { await navigator.clipboard?.writeText(text); setCopied(d.id) }}
                    className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50">{copied === d.id ? t('Copied') : t('Copy')}</button>
                  <a href={`/c/${token}`} target="_blank" rel="noreferrer" className="text-xs text-brand-700 hover:underline">{t('Link')}</a>
                </li>
              )
            })}
          </ul>
        </Modal>
      )}
    </section>
  )
}

function Routes({ city, day }) {
  const { t } = useT()
  const { deliveries, districts, drivers, vehicles, planDeliveries, setDeliveryDistrict, cancelDelivery, organization, whatsappMessages } = useData()
  const lastWa = new Map()
  for (const m of [...whatsappMessages].reverse()) if (m.kind !== 'reply') lastWa.set(m.deliveryId, m)
  const dn = useDistrictName()
  const settings = settingsOf(organization)
  const [adding, setAdding] = useState(false)
  const [stopForm, setStopForm] = useState(null) // 'new' or a stop to edit
  const [result, setResult] = useState(null)
  const cityDistricts = districts.filter((d) => d.city === city)
  const districtOf = new Map(districts.map((d) => [d.id, d]))
  const profiles = useMemo(() => districtProfiles(districts, deliveries, city), [districts, deliveries, city])

  const todays = deliveries.filter((d) => d.city === city && d.day === day && d.driverId && d.status !== 'Cancelled')
  const busyElsewhere = new Set(deliveries.filter((d) => d.city !== city && d.day === day && d.driverId && OPEN_DELIVERY.includes(d.status)).map((d) => d.driverId))
  const onRoute = [...new Set(todays.map((d) => d.driverId))]
  const based = drivers.filter((dr) => vehicles.some((v) => v.driverId === dr.id && v.base === city)).map((dr) => dr.id)
  const [chosen, setChosen] = useState(() => new Set(onRoute.length ? onRoute : based.length ? based : drivers.slice(0, 3).map((d) => d.id)))

  const unplanned = deliveries.filter((d) => d.city === city && ['Pending'].includes(d.status) && (!d.day || d.day <= day))
  const later = deliveries.filter((d) => d.city === city && d.status === 'Pending' && d.day > day)
  const delivered = todays.filter((d) => d.status === 'Delivered').length
  const waiting = todays.filter((d) => d.status === 'NoAnswer').length
  const recent = deliveries.filter((d) => d.city === city && (d.attempts || []).length)
  const firstOk = recent.length ? recent.filter((d) => d.attempts[0].result === 'delivered').length / recent.length : null

  const plan = async () => {
    const r = await planDeliveries({ city, day, driverIds: [...chosen] })
    if (r) setResult({ planned: r.routes.reduce((n, x) => n + x.stops.length, 0), drivers: r.routes.filter((x) => x.stops.length).length, left: r.unplanned.length })
  }
  const [now] = useState(() => new Date())
  const nowMin = minutesAfterStart(now, settings.startTime)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[['Stops on routes', todays.length], ['Delivered', delivered], ['Waiting for a second visit', waiting], ['To plan', unplanned.length]].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">{t(k)}</div>
            <div className="tabular mt-1 text-2xl font-semibold text-ink">{v}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">{t('Delivered on the first visit in {city}: {pct}', { city: t(city), pct: pct(firstOk) })}</p>

      <Confirmations city={city} day={day} />

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">{t('Drivers working in {city}', { city: t(city) })}</h2>
            <p className="mt-1 text-xs text-slate-500">{t('Each driver gets a zone of neighbouring districts, filled up to the shift ({h} h) with as many stops as fit. Districts where customers often do not answer come first, so there is time to come back the same day.', { h: settings.shiftMinutes / 60 })}</p>
          </div>
          <button onClick={plan} disabled={!chosen.size || !cityDistricts.length}
            className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">
            <RouteIcon size={16} /> {t('Plan routes')}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {drivers.map((dr) => {
            const busy = busyElsewhere.has(dr.id)
            return (
              <label key={dr.id} className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm ${chosen.has(dr.id) ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-600'} ${busy ? 'opacity-50' : ''}`}>
                <input type="checkbox" disabled={busy} checked={chosen.has(dr.id)} onChange={(e) => {
                  const n = new Set(chosen)
                  if (e.target.checked) n.add(dr.id); else n.delete(dr.id)
                  setChosen(n)
                }} />
                <bdi>{dr.name}</bdi>{busy && <span className="text-xs">({t('other city')})</span>}
              </label>
            )
          })}
        </div>
        {result && (
          <p role="status" className="mt-3 text-sm text-emerald-700">
            {t('Planned {n} stops for {d} drivers.', { n: result.planned, d: result.drivers })}{result.left > 0 && <span className="text-amber-700"> {t('{n} did not fit and stay for the next plan.', { n: result.left })}</span>}
          </p>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {onRoute.map((driverId) => {
          const stops = todays.filter((d) => d.driverId === driverId).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
          const left = stops.filter((d) => d.status !== 'Delivered')
          const isToday = day === todayStr(now)
          const t2 = routeTimes(city, left.map((d) => ({ districtId: d.districtId, secondVisit: d.status === 'NoAnswer' })), profiles, { start: isToday ? Math.max(0, nowMin) : 0 })
          const dirs = [...new Set(stops.map((d) => districtOf.get(d.districtId)).filter(Boolean).map((d) => compassOf(bearing(DEPOTS[city], [d.lat, d.lng]))))]
          const dr = drivers.find((x) => x.id === driverId)
          return (
            <section key={driverId} aria-label={t('Route of {name}', { name: dr?.name || driverId })} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-ink"><bdi>{dr?.name || driverId}</bdi></div>
                <span className="text-xs text-slate-500">{dirs.map((x) => t(`dir:${x}`)).join(t(', '))}</span>
              </div>
              <div className="mt-2 text-sm text-slate-600">
                {t('{done} of {n} delivered', { done: stops.length - left.length, n: stops.length })} · {t('finishes about {time}', { time: clockAt(t2.driving, settings.startTime) })}
              </div>
              <div className="mt-1 text-xs text-slate-500">{[...new Set(stops.map((d) => dn(districtOf.get(d.districtId))))].join(t(', '))}</div>
              <Link to={`/deliveries/route/${driverId}?city=${city}&day=${day}`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                <MapPinned size={14} /> {t('Open route sheet')}
              </Link>
            </section>
          )
        })}
        {!onRoute.length && <p className="text-sm text-slate-500 md:col-span-2">{t('No routes for this day yet. Choose the drivers and plan routes.')}</p>}
      </div>

      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-sm font-semibold text-ink">{t('Stops to plan')}</h2>
          <div className="flex gap-2">
            <button onClick={() => setStopForm('new')} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Plus size={14} /> {t('New stop')}
            </button>
            <button onClick={() => setAdding(true)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Plus size={14} /> {t('Add shipments')}
            </button>
          </div>
        </div>
        <table aria-label={t('Stops to plan')} className="mt-2 w-full min-w-[720px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>{['Stop', 'Shipment / parcel', 'Recipient', 'District', 'Status', 'Confirmation', ''].map((h) => <th key={h} className="px-4 py-2 text-start font-medium">{h && t(h)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {unplanned.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-2 font-medium text-ink">{d.id}</td>
                <td className="px-4 py-2 text-slate-600">{d.shipmentId ? <Link to={`/shipments/${d.shipmentId}`} className="text-brand-700 hover:underline">{d.shipmentId}</Link> : d.reference}</td>
                <td className="px-4 py-2 text-slate-600">
                  <bdi>{d.recipient}</bdi>
                  <div className={`text-xs ${d.phone ? 'text-slate-500' : 'text-rose-600'}`} dir="ltr">{d.phone || t('No mobile number')}</div>
                </td>
                <td className="px-4 py-2">
                  <select value={d.districtId || ''} onChange={(e) => setDeliveryDistrict(d.id, e.target.value)} aria-label={t('District for {id}', { id: d.id })}
                    className={`rounded-md border bg-white px-2 py-1 text-sm ${d.districtId ? 'border-slate-200' : 'border-rose-300'}`}>
                    <option value="">{t('District…')}</option>
                    {cityDistricts.map((x) => <option key={x.id} value={x.id}>{dn(x)}</option>)}
                  </select>
                </td>
                <td className="px-4 py-2"><DeliveryBadge delivery={d} /></td>
                <td className="px-4 py-2"><ConfirmBadge delivery={d} /><WhatsAppBadge message={lastWa.get(d.id)} /></td>
                <td className="px-4 py-2 text-end whitespace-nowrap">
                  <button onClick={() => setStopForm(d)} aria-label={t('Edit {id}', { id: d.id })} className="me-3 text-xs font-medium text-brand-700 hover:underline">{t('Edit')}</button>
                  <button onClick={() => cancelDelivery(d.id)} className="text-xs text-slate-500 hover:text-rose-700">{t('Cancel stop')}</button>
                </td>
              </tr>
            ))}
            {!unplanned.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">{t('Every stop is on a route.')}</td></tr>}
          </tbody>
        </table>
        {later.length > 0 && <p className="px-5 py-3 text-xs text-slate-500">{t('{n} stops are moved to a later day.', { n: later.length })}</p>}
      </section>

      {stopForm && (
        <Modal title={stopForm === 'new' ? t('New stop') : t('Edit {id}', { id: stopForm.id })} onClose={() => setStopForm(null)}>
          <StopForm city={city} day={day} stop={stopForm === 'new' ? null : stopForm} onDone={() => setStopForm(null)} />
        </Modal>
      )}
      {adding && <Modal title={t('Add shipments to deliver')} onClose={() => setAdding(false)}><AddShipments city={city} onDone={() => setAdding(false)} /></Modal>}
    </div>
  )
}

export default function Deliveries() {
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const city = LASTMILE_CITIES.includes(params.get('city')) ? params.get('city') : 'Riyadh'
  const tab = params.get('tab') === 'districts' ? 'districts' : 'routes'
  const { organization } = useData()
  // After the shift has ended, plan for tomorrow by default.
  const [defaultDay] = useState(() => {
    const now = new Date()
    const s = settingsOf(organization)
    return minutesAfterStart(now, s.startTime) >= s.shiftMinutes ? nextDay(todayStr(now)) : todayStr(now)
  })
  const day = params.get('day') || defaultDay
  const set = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }) }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t('Last-mile delivery')}</h1>
          <p className="text-sm text-slate-500">{t('Districts by ease of delivery, driver routes and same-day second visits')}</p>
        </div>
        <label className="text-sm text-slate-600">{t('Day')}{' '}
          <input type="date" value={day} onChange={(e) => e.target.value && set('day', e.target.value)} className="ms-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm" />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
        <div className="flex gap-1">
          {LASTMILE_CITIES.map((c) => (
            <button key={c} onClick={() => set('city', c)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${city === c ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>{t(c)}</button>
          ))}
        </div>
        <div className="flex gap-1 pb-1">
          {[['routes', 'Routes'], ['districts', 'Districts']].map(([k, l]) => (
            <button key={k} onClick={() => set('tab', k)}
              className={`rounded px-2.5 py-1 text-xs font-medium ${tab === k ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t(l)}</button>
          ))}
        </div>
      </div>
      {tab === 'districts' ? <Districts key={city} city={city} /> : <Routes key={`${city}:${day}`} city={city} day={day} />}
    </div>
  )
}
