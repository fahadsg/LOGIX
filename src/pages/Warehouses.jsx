import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import Modal from '../components/Modal.jsx'
import Confirm from '../components/Confirm.jsx'
import { WarehouseForm } from './FleetForms.jsx'
import { isTracked, warehousePallets } from '../data/inventory.js'
import { useT } from '../i18n/index.jsx'

export default function Warehouses() {
  const { t } = useT()
  const data = useData()
  const { warehouses, shipments, deleteWarehouse } = data
  const { user } = useAuth()
  const edit = can(user, 'warehouses:edit')
  const [form, setForm] = useState(null) // { initial? }
  const [removing, setRemoving] = useState(null)

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t("Warehouses")}</h1>
          <p className="text-sm text-slate-500">{t("Capacity and today's flow per location")}</p>
        </div>
        {edit && (
          <button onClick={() => setForm({})} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
            <Plus size={16} /> {t("Add warehouse")}
          </button>
        )}
      </div>

      {!warehouses.length && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-12 text-center text-sm text-slate-500">{t("No warehouses yet.")}</div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {warehouses.map((w) => {
          const tracked = isTracked(data, w.id)
          const used = warehousePallets(data, w)
          const holdsStock = (tracked && used > 0) || data.receipts.some((r) => r.warehouseId === w.id)
          const pct = w.capacityPallets ? Math.round((used / w.capacityPallets) * 100) : 0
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
                <div className="flex items-center gap-1">
                  {pct >= 90 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">{t("Near full")}</span>}
                  {edit && (
                    <>
                      <button onClick={() => setForm({ initial: w })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-ink" aria-label={t('Edit {name}', { name: w.name })}><Pencil size={15} /></button>
                      <button onClick={() => setRemoving(w)} disabled={holdsStock} title={holdsStock ? t("Has stock or receipts: cannot delete") : undefined}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400" aria-label={t('Delete {name}', { name: w.name })}><Trash2 size={15} /></button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-5 flex items-baseline justify-between text-sm">
                <span className="text-slate-500">{t("Utilization")}</span>
                <span className="tabular font-medium text-ink">{pct}% <span className="font-normal text-slate-500">· {t('{used} / {cap} pallets', { used: used.toLocaleString(), cap: w.capacityPallets.toLocaleString() })}</span></span>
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
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>{w.manager && t('Manager: {name}', { name: w.manager })}</span>
                {tracked
                  ? <Link to={`/inventory?warehouse=${w.id}`} className="font-medium text-brand-700 hover:underline">{t("Counted from stock · View stock")}</Link>
                  : can(user, 'inventory:locations') && <Link to={`/inventory?tab=locations&warehouse=${w.id}`} className="font-medium text-brand-700 hover:underline">{t("Set up storage locations")}</Link>}
              </div>
            </section>
          )
        })}
      </div>

      {form && (
        <Modal title={form.initial ? t("Edit warehouse") : t("Add warehouse")} onClose={() => setForm(null)}>
          <WarehouseForm initial={form.initial} onDone={() => setForm(null)} />
        </Modal>
      )}
      {removing && (
        <Confirm title={t("Delete warehouse")} message={t('Delete {name}?', { name: removing.name })} confirmLabel={t("Delete")}
          onConfirm={() => deleteWarehouse(removing.id)} onClose={() => setRemoving(null)} />
      )}
    </div>
  )
}
