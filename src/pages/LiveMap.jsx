import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker, Polyline, Popup, Tooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { CITY_COORDS, fmtDate } from '../data/mock.js'
import { useData } from '../data/store.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import Lane from '../components/Lane.jsx'
import { useT } from '../i18n/index.jsx'

// Mock position: how far along the lane each status is. Phase 3 replaces this with GPS pings.
const PROGRESS = { 'Picked up': 0.1, 'In transit': 0.5, Delayed: 0.45, 'Out for delivery': 0.92 }
const COLOR = { 'Picked up': '#0284c7', 'In transit': '#4f46e5', Delayed: '#e11d48', 'Out for delivery': '#d97706' }

const lerp = ([a, b], [c, d], t) => [a + (c - a) * t, b + (d - b) * t]

export default function LiveMap() {
  const { t } = useT()
  const { shipments, warehouses } = useData()
  const [selected, setSelected] = useState(null)
  const moving = shipments.filter((s) => PROGRESS[s.status] !== undefined)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">{t("Live map")}</h1>
        <p className="text-sm text-slate-500">{t('{n} shipments on the move · positions are estimated from status', { n: moving.length })}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <div className="h-[560px] overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-3">
          <MapContainer center={[26, 45]} zoom={5} scrollWheelZoom className="h-full w-full">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {warehouses.map((w) => (
              <CircleMarker key={w.id} center={CITY_COORDS[w.city]} radius={7} pathOptions={{ color: '#0f172a', fillColor: '#ffffff', fillOpacity: 1, weight: 2 }}>
                <Tooltip><bdi>{w.name}</bdi></Tooltip>
              </CircleMarker>
            ))}
            {moving.map((s) => {
              const a = CITY_COORDS[s.origin], b = CITY_COORDS[s.destination]
              const active = selected === s.id
              return (
                <Fragment key={s.id}>
                  <Polyline positions={[a, b]} pathOptions={{ color: COLOR[s.status], weight: active ? 3 : 1, opacity: active ? 0.9 : 0.35, dashArray: '4 6' }} />
                  <CircleMarker
                    center={lerp(a, b, PROGRESS[s.status])}
                    radius={active ? 8 : 5}
                    pathOptions={{ color: '#fff', weight: 1.5, fillColor: COLOR[s.status], fillOpacity: 1 }}
                    eventHandlers={{ click: () => setSelected(s.id) }}
                  >
                    <Popup>
                      <div className="text-sm">
                        <Link to={`/shipments/${s.id}`} className="font-semibold">{s.id}</Link>
                        <div><Lane from={s.origin} to={s.destination} /></div>
                        <div>{t(s.status)} · {t('ETA {date}', { date: fmtDate(s.eta) })}</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                </Fragment>
              )
            })}
          </MapContainer>
        </div>

        <aside className="flex h-[560px] flex-col rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-ink">{t("On the move")}</div>
          <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {moving.map((s) => (
              <li key={s.id}>
                <button onClick={() => setSelected(s.id)} className={`w-full px-4 py-3 text-start text-sm hover:bg-slate-50 ${selected === s.id ? 'bg-brand-50' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">{s.id}</span>
                    <StatusBadge status={s.status} />
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500"><Lane from={s.origin} to={s.destination} /></div>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  )
}
