import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Wrench } from 'lucide-react'
import { useData } from '../data/store.jsx'
import Lane from '../components/Lane.jsx'
import { useT } from '../i18n/index.jsx'

const vStyle = {
  Available: 'bg-emerald-50 text-emerald-700',
  'On trip': 'bg-indigo-50 text-indigo-700',
  Maintenance: 'bg-amber-50 text-amber-800',
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold text-ink">{value}</div>
    </div>
  )
}

export default function Fleet() {
  const { t } = useT()
  const { vehicles, drivers, shipments, setVehicleDriver, setVehicleMaintenance } = useData()
  const [tab, setTab] = useState('vehicles')
  const tripOf = (vid) => shipments.find((s) => s.vehicleId === vid && s.status !== 'Delivered')
  const truckOf = (did) => vehicles.find((v) => v.driverId === did)
  const n = (st) => vehicles.filter((v) => v.status === st).length

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">{t("Fleet")}</h1>
        <p className="text-sm text-slate-500">{t("Vehicles, drivers and availability")}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("Vehicles")} value={vehicles.length} />
        <Stat label={t("Available")} value={n('Available')} />
        <Stat label={t("On trip")} value={n('On trip')} />
        <Stat label={t("In maintenance")} value={n('Maintenance')} />
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {[['vehicles', 'Vehicles'], ['drivers', 'Drivers']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>
            {t(l)}
          </button>
        ))}
      </div>

      {tab === 'vehicles' ? (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[900px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>{['Vehicle', 'Type', 'Base', 'Driver', 'Current trip', 'Service due', 'Status', ''].map((h, i) => <th key={i} className="px-4 py-3 font-medium">{h && t(h)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vehicles.map((v) => {
                const trip = tripOf(v.id)
                const kmLeft = v.nextServiceKm - v.odometerKm
                return (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{v.id}</div>
                      <div className="text-xs text-slate-500"><bdi>{v.plate}</bdi></div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t(v.type)}<div className="text-xs text-slate-500">{t('{n} kg', { n: v.capacityKg.toLocaleString() })}</div></td>
                    <td className="px-4 py-3 text-slate-600">{t(v.base)}</td>
                    <td className="px-4 py-3">
                      <select value={v.driverId || ''} onChange={(e) => setVehicleDriver(v.id, e.target.value)}
                        className="w-44 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
                        <option value="">{t("Unassigned")}</option>
                        {drivers.map((d) => <option key={d.id} value={d.id}><bdi>{d.name}</bdi></option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      {trip ? <Link to={`/shipments/${trip.id}`} className="text-brand-700 hover:underline">{trip.id}<div className="text-xs text-slate-500"><Lane from={trip.origin} to={trip.destination} /></div></Link> : <span className="text-slate-400">—</span>}
                    </td>
                    <td className={`tabular px-4 py-3 ${kmLeft < 3000 ? 'text-amber-700' : 'text-slate-600'}`}>
                      {t('in {n} km', { n: kmLeft.toLocaleString() })}
                    </td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${vStyle[v.status]}`}>{t(v.status)}</span></td>
                    <td className="px-4 py-3 text-end">
                      {v.status !== 'On trip' && (
                        <button onClick={() => setVehicleMaintenance(v.id, v.status !== 'Maintenance')}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">
                          <Wrench size={13} /> {t(v.status === 'Maintenance' ? 'Return to service' : 'Send to maintenance')}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>{['Driver', 'Phone', 'License', 'Rating', 'Vehicle', 'Current trip'].map((h) => <th key={h} className="px-4 py-3 font-medium">{t(h)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {drivers.map((d) => {
                const truck = truckOf(d.id)
                const trip = truck && tripOf(truck.id)
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><div className="font-medium text-ink"><bdi>{d.name}</bdi></div><div className="text-xs text-slate-500">{d.id}</div></td>
                    <td className="tabular px-4 py-3 text-slate-600">{d.phone}</td>
                    <td className="px-4 py-3 text-slate-600">{t(d.license)}</td>
                    <td className="tabular px-4 py-3 text-slate-600">{d.rating}</td>
                    <td className="px-4 py-3 text-slate-600">{truck ? truck.id : <span className="text-slate-400">—</span>}</td>
                    <td className="px-4 py-3">{trip ? <Link to={`/shipments/${trip.id}`} className="text-brand-700 hover:underline">{trip.id}</Link> : <span className="text-slate-400">{t("Off duty")}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
