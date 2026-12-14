import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getShipment, fmtDate } from '../data/mock.js'
import StatusBadge from '../components/StatusBadge.jsx'
import Timeline from '../components/Timeline.jsx'

export default function ShipmentDetail() {
  const { id } = useParams()
  const s = getShipment(id)

  if (!s) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-slate-600">Shipment <strong>{id}</strong> was not found.</p>
        <Link to="/shipments" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline">Back to shipments</Link>
      </div>
    )
  }

  const fields = [
    ['Customer', s.customer], ['Carrier', s.carrier], ['Mode', s.mode],
    ['Pieces', s.pieces], ['Weight', `${s.weightKg.toLocaleString()} kg`], ['Declared value', `$${s.valueUsd.toLocaleString()}`],
    ['Created', fmtDate(s.createdAt)], ['ETA', fmtDate(s.eta)],
  ]

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/shipments" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft size={16} /> Shipments
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold text-ink">{s.id}</h1>
        <StatusBadge status={s.status} />
      </div>
      <p className="-mt-3 text-sm text-slate-500">{s.origin} → {s.destination}</p>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-3">
          <h2 className="mb-5 text-sm font-semibold text-ink">Tracking history</h2>
          <Timeline events={s.events} delayed={s.status === 'Delayed'} />
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="mb-4 text-sm font-semibold text-ink">Details</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
            {fields.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="tabular mt-0.5 font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  )
}
