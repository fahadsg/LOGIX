import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Plus, ArrowRightLeft } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { palletsOf } from '../data/inventory.js'
import { fmtDateTime } from '../data/mock.js'
import Modal from '../components/Modal.jsx'
import { ProductForm, StockForm, MoveForm } from './InventoryForms.jsx'
import IconButton from '../components/IconButton.jsx'
import Lot from '../components/Lot.jsx'
import { useT } from '../i18n/index.jsx'
import MovementTable from '../components/MovementTable.jsx'

export default function ProductDetail() {
  const { t } = useT()
  const { id } = useParams()
  const { products, stock, locations, warehouses, customers, movements } = useData()
  const [modal, setModal] = useState(null)
  const close = () => setModal(null)
  const p = products.find((x) => x.id === id)
  if (!p) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-slate-600">{t('Product {id} was not found.', { id })}</p>
        <Link to="/inventory?tab=products" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">{t("Back to products")}</Link>
      </div>
    )
  }
  const customer = customers.find((c) => c.id === p.customerId)
  const rows = stock.filter((s) => s.productId === p.id)
    .map((s) => {
      const loc = locations.find((l) => l.id === s.locationId)
      return { ...s, loc, warehouse: warehouses.find((w) => w.id === loc?.warehouseId) }
    })
    .sort((a, b) => `${a.warehouse?.name}${a.loc?.code}`.localeCompare(`${b.warehouse?.name}${b.loc?.code}`))
  const qty = rows.reduce((n, s) => n + s.quantity, 0)
  const pallets = rows.reduce((n, s) => n + palletsOf(s.quantity, p), 0)

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/inventory?tab=products" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={15} className="rtl:rotate-180" /> {t("Products")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink"><bdi>{p.sku}</bdi> · <bdi>{p.name}</bdi></h1>
          <p className="text-sm text-slate-500">
            {customer ? <Link to={`/customers/${customer.id}`} className="text-brand-700 hover:underline"><bdi>{customer.name}</bdi></Link> : p.customerId}
            {' · '}{t(p.unit)} · {t('{n} per pallet', { n: p.unitsPerPallet })}{p.weightKg != null && ` · ${t('{n} kg', { n: p.weightKg })}`}
            {p.barcode && <> · <bdi>{p.barcode}</bdi></>}{p.trackLots && ` · ${t('Lot-tracked')}`}{p.reorderLevel != null && ` · ${t('Reorder at {n}', { n: p.reorderLevel.toLocaleString() })}`}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setModal({ kind: 'edit' })} className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Pencil size={14} /> {t("Edit")}</button>
          <button onClick={() => setModal({ kind: 'add' })} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"><Plus size={16} /> {t("Add stock")}</button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[[t("In stock"), `${qty.toLocaleString()} ${t(p.unit)}`], [t("Pallets"), pallets.toLocaleString()], [t("Locations"), rows.length]].map(([l, v]) => (
          <div key={l} className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-sm text-slate-500">{l}</div><div className="tabular mt-1 text-xl font-semibold text-ink">{v}</div></div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table aria-label={t("Stock")} className="w-full min-w-[640px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>{[t("Warehouse"), t("Location"), t("Lot"), t("Quantity"), t("Pallets"), t("Last updated"), ''].map((h, i) => <th key={i} className={`px-4 py-3 font-medium ${i === 3 || i === 4 ? 'text-end' : ''}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-600"><bdi>{s.warehouse?.name}</bdi></td>
                <td className="px-4 py-3 font-medium text-ink"><bdi>{s.loc?.code}</bdi></td>
                <td className="px-4 py-3"><Lot lot={s.lot} expiresOn={s.expiresOn} /></td>
                <td className="tabular px-4 py-3 text-end text-ink">{s.quantity.toLocaleString()}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{palletsOf(s.quantity, p)}</td>
                <td className="px-4 py-3 text-slate-500">{s.updatedAt ? fmtDateTime(s.updatedAt) : '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 text-end">
                  <IconButton label={t('Adjust {name}', { name: s.loc?.code })} onClick={() => setModal({ kind: 'set', row: s })}><Pencil size={15} /></IconButton>
                  <IconButton label={t('Move {name}', { name: s.loc?.code })} onClick={() => setModal({ kind: 'move', row: s })}><ArrowRightLeft size={15} /></IconButton>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">{t("This product is not in stock anywhere.")}</td></tr>}
          </tbody>
        </table>
      </div>

      <MovementTable title={t("Recent movements")} rows={movements.filter((m) => m.productId === p.id).slice(0, 25)} locations={locations} />

      {modal?.kind === 'edit' && <Modal title={t('Edit product {sku}', { sku: p.sku })} onClose={close}><ProductForm initial={p} onDone={close} /></Modal>}
      {modal?.kind === 'add' && <Modal title={t("Add stock")} onClose={close}><StockForm mode="add" productId={p.id} onDone={close} /></Modal>}
      {modal?.kind === 'set' && <Modal title={t("Adjust stock")} onClose={close}><StockForm mode="set" productId={p.id} locationId={modal.row.locationId} lot={modal.row.lot} onDone={close} /></Modal>}
      {modal?.kind === 'move' && <Modal title={t("Move stock")} onClose={close}><MoveForm productId={p.id} fromLoc={modal.row.locationId} lot={modal.row.lot} onDone={close} /></Modal>}
    </div>
  )
}
