import { DeliveryBadge } from '../components/DeliveryBadge.jsx'
import { useDistrictName } from '../i18n/useDistrictName.js'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Truck } from 'lucide-react'
import { fmtDate, fmtDay, fmtDateTime, STATUSES } from '../data/mock.js'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import StatusBadge from '../components/StatusBadge.jsx'
import Timeline from '../components/Timeline.jsx'
import Lane from '../components/Lane.jsx'
import { useT } from '../i18n/index.jsx'

const select = 'w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

export default function ShipmentDetail() {
  const { t } = useT()
  const { id } = useParams()
  const { getShipment, vehicles, drivers, setStatus, assignVehicle, isVehicleFree, deliveries, districts } = useData()
  const dn = useDistrictName()
  const { user } = useAuth()
  const s = getShipment(id)

  if (!s) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-slate-600">{t("Shipment")} <strong>{id}</strong> {t("was not found.")}</p>
        <Link to="/shipments" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline">{t("Back to shipments")}</Link>
      </div>
    )
  }

  const vehicle = vehicles.find((v) => v.id === s.vehicleId)
  const driver = vehicle && drivers.find((d) => d.id === vehicle.driverId)
  const dispatch = can(user, 'shipments:dispatch')
  const editable = dispatch || s.status === 'Pending'
  const options = vehicles.filter((v) => v.id === s.vehicleId || (v.status !== 'Maintenance' && isVehicleFree(v.id, s.id)))

  const fields = [
    ['Customer', dispatch ? <Link key="c" to={`/customers/${s.customerId}`} className="text-brand-700 hover:underline"><bdi>{s.customer}</bdi></Link> : s.customer], ['Carrier', t(s.carrier)], ['Mode', t(s.mode)],
    ['Pieces', s.pieces], ['Weight', t('{n} kg', { n: Number(s.weightKg).toLocaleString() })], ['Declared value', `$${Number(s.valueUsd).toLocaleString()}`],
    ['Created', fmtDate(s.createdAt)], ['ETA', fmtDate(s.eta)],
  ]

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/shipments" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft size={16} className="rtl:rotate-180" /> {t("Shipments")}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold text-ink">{s.id}</h1>
        <StatusBadge status={s.status} />
        {editable && <Link to={`/shipments/${s.id}/edit`} className="ms-auto inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <Pencil size={14} /> {t("Edit")}
        </Link>}
      </div>
      <p className="-mt-3 text-sm text-slate-500"><Lane from={s.origin} to={s.destination} /></p>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-3">
          <h2 className="mb-5 text-sm font-semibold text-ink">{t("Tracking history")}</h2>
          <Timeline events={s.events} delayed={s.status === 'Delayed'} />
        </section>

        <div className="space-y-4 lg:col-span-2">
          {deliveries.filter((d) => d.shipmentId === s.id && d.status !== 'Cancelled').map((d) => (
            <section key={d.id} aria-label={t('Delivery to the door')} className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">{t('Delivery to the door')}</h2>
                <DeliveryBadge delivery={d} />
              </div>
              <div className="mt-2 text-sm text-slate-600">{t(d.city)} · {dn(districts.find((x) => x.id === d.districtId))}{d.day && <> · {fmtDay(d.day)}</>}</div>
              {(d.attempts || []).length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-slate-500">
                  {d.attempts.map((a) => <li key={a.at}>{fmtDateTime(a.at)} · {t(`attempt:${a.result}`)}</li>)}
                </ul>
              )}
              {d.status === 'NoAnswer' && d.nextAttemptAt && <p className="mt-2 text-xs font-medium text-amber-800">{t('Nobody answered. The driver comes back after {time} today.', { time: new Date(d.nextAttemptAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</p>}
            </section>
          ))}
          {dispatch && <section className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-ink">{t("Dispatch")}</h2>
            <label htmlFor="dispatch-status" className="block text-xs text-slate-500">{t("Status")}</label>
            <select id="dispatch-status" className={`${select} mt-1`} value={s.status} onChange={(e) => setStatus(s.id, e.target.value)}>
              {STATUSES.map((x) => <option key={x} value={x}>{t(x)}</option>)}
            </select>
            {s.mode === 'Road' && (
              <>
                <label htmlFor="dispatch-vehicle" className="mt-4 block text-xs text-slate-500">{t("Assigned vehicle")}</label>
                <select id="dispatch-vehicle" className={`${select} mt-1`} value={s.vehicleId || ''} onChange={(e) => assignVehicle(s.id, e.target.value)}>
                  <option value="">{t("Not assigned")}</option>
                  {options.map((v) => <option key={v.id} value={v.id}>{v.id} · {t(v.type)} · {t(v.base)}</option>)}
                </select>
                {vehicle && (
                  <div className="mt-3 flex items-center gap-3 rounded-md bg-slate-50 p-3 text-sm">
                    <Truck size={18} className="text-slate-500" />
                    <div>
                      <div className="font-medium text-ink">{vehicle.plate}</div>
                      <div className="text-xs text-slate-500">{driver ? <><bdi>{driver.name}</bdi> · <bdi>{driver.phone}</bdi></> : t('No driver assigned')}</div>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>}

          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-ink">{t("Details")}</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              {fields.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-500">{t(k)}</dt>
                  <dd className="tabular mt-0.5 font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </div>
  )
}
