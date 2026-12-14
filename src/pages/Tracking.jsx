import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fmtDate } from '../data/mock.js'
import { useData } from '../data/store.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import Timeline from '../components/Timeline.jsx'
import Lane from '../components/Lane.jsx'
import { useT } from '../i18n/index.jsx'

export default function Tracking() {
  const { t } = useT()
  const { getShipment } = useData()
  const [params, setParams] = useSearchParams()
  const id = params.get('id') || ''
  const [input, setInput] = useState(id)
  const s = id ? getShipment(id) : null

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">{t("Track a shipment")}</h1>
        <p className="text-sm text-slate-500">{t("Enter a shipment number to see where it is.")}</p>
      </div>
      <form
        onSubmit={(e) => { e.preventDefault(); setParams(input.trim() ? { id: input.trim() } : {}) }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("SHP-10240")}
          className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <button className="rounded-md bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700">{t("Track")}</button>
      </form>

      {id && !s && <p className="text-sm text-rose-700">No shipment found for “{id}”.</p>}

      {s && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <Link to={`/shipments/${s.id}`} className="font-semibold text-ink hover:underline">{s.id}</Link>
              <div className="text-sm text-slate-500"><Lane from={s.origin} to={s.destination} /> · {t('ETA {date}', { date: fmtDate(s.eta) })}</div>
            </div>
            <StatusBadge status={s.status} />
          </div>
          <Timeline events={s.events} delayed={s.status === 'Delayed'} />
        </section>
      )}
    </div>
  )
}
