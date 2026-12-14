import { Link } from 'react-router-dom'
import { useData } from '../data/store.jsx'
import { useT } from '../i18n/index.jsx'

export default function Warehouses() {
  const { t } = useT()
  const { warehouses, shipments } = useData()

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">{t("Warehouses")}</h1>
        <p className="text-sm text-slate-500">{t("Capacity and today's flow per location")}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {warehouses.map((w) => {
          const pct = Math.round((w.usedPallets / w.capacityPallets) * 100)
          const inbound = shipments.filter((s) => s.destination === w.city && ['In transit', 'Delayed', 'Picked up'].includes(s.status))
          const outbound = shipments.filter((s) => s.origin === w.city && ['Pending', 'Picked up'].includes(s.status))
          const bar = pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-brand-500'
          return (
            <section key={w.id} className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-semibold text-ink"><bdi>{w.name}</bdi></h2>
                  <div className="text-xs text-slate-500">{w.id} · {t(w.city)} · {t('{n} docks', { n: w.docks })}</div>
                </div>
                {pct >= 90 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">{t("Near full")}</span>}
              </div>

              <div className="mt-5 flex items-baseline justify-between text-sm">
                <span className="text-slate-500">{t("Utilization")}</span>
                <span className="tabular font-medium text-ink">{pct}% <span className="font-normal text-slate-500">· {t('{used} / {cap} pallets', { used: w.usedPallets.toLocaleString(), cap: w.capacityPallets.toLocaleString() })}</span></span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${bar}`} style={{ width: `${pct}%` }} /></div>

              <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                {[['Inbound', inbound], ['Outbound', outbound]].map(([label, list]) => (
                  <div key={label} className="rounded-md bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">{t(label)}</div>
                    <div className="tabular text-lg font-semibold text-ink">{list.length}</div>
                    <div className="mt-1 space-y-0.5">
                      {list.slice(0, 3).map((s) => (
                        <Link key={s.id} to={`/shipments/${s.id}`} className="block truncate text-xs text-brand-700 hover:underline">{s.id}</Link>
                      ))}
                      {list.length > 3 && <div className="text-xs text-slate-500">{t('+{n} more', { n: list.length - 3 })}</div>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 text-xs text-slate-500">{t('Manager: {name}', { name: w.manager })}</div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
