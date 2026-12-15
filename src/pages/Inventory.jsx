import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Pencil, Trash2, ArrowRightLeft } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { findProductByCode, locationPallets, palletsOf } from '../data/inventory.js'
import Modal from '../components/Modal.jsx'
import Confirm from '../components/Confirm.jsx'
import IconButton from '../components/IconButton.jsx'
import Lot from '../components/Lot.jsx'
import ScanButton from '../components/Scanner.jsx'
import { ProductForm, StockForm, MoveForm, LocationsForm, LocationEditForm } from './InventoryForms.jsx'
import { useT } from '../i18n/index.jsx'

const select = 'rounded-md border border-slate-200 bg-white px-3 py-2 text-sm'
const search = 'w-full max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
const th = 'px-4 py-3 font-medium'

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold text-ink">{value}</div>
    </div>
  )
}

export default function Inventory() {
  const { t } = useT()
  const data = useData()
  const { products, stock, locations, warehouses, customers, receiptLines, deleteProduct, deleteLocation } = data
  const { user } = useAuth()
  const admin = can(user, 'inventory:locations')
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'stock'
  const q = params.get('q') || ''
  const param = (k, v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })
  const tracked = warehouses.filter((w) => locations.some((l) => l.warehouseId === w.id))
  const wid = params.get('warehouse') || ''
  const locWarehouse = wid || tracked[0]?.id || warehouses[0]?.id || ''
  const [modal, setModal] = useState(null)
  const close = () => setModal(null)

  const ix = useMemo(() => ({
    product: new Map(products.map((p) => [p.id, p])),
    location: new Map(locations.map((l) => [l.id, l])),
    warehouse: new Map(warehouses.map((w) => [w.id, w])),
    customer: new Map(customers.map((c) => [c.id, c])),
  }), [products, locations, warehouses, customers])

  const totalPallets = stock.reduce((n, s) => n + palletsOf(s.quantity, ix.product.get(s.productId)), 0)
  const usedLocations = new Set(stock.map((s) => s.locationId)).size
  const match = (p) => !q || `${p.sku} ${p.name} ${ix.customer.get(p.customerId)?.name || ''}`.toLowerCase().includes(q.toLowerCase())

  const stockRows = stock
    .map((s) => ({ ...s, product: ix.product.get(s.productId), location: ix.location.get(s.locationId) }))
    .filter((s) => s.product && s.location && match(s.product) && (!wid || s.location.warehouseId === wid))
    .sort((a, b) => a.product.sku.localeCompare(b.product.sku) || a.location.code.localeCompare(b.location.code))

  const tabs = [['stock', t('Stock')], ['products', t('Products')], ['locations', t('Locations')]]
  const addButton = {
    stock: [t('Add stock'), () => setModal({ kind: 'stock' })],
    products: [t('Add product'), () => setModal({ kind: 'product' })],
    locations: admin ? [t('Add locations'), () => setModal({ kind: 'locations' })] : null,
  }[tab]

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t("Inventory")}</h1>
          <p className="text-sm text-slate-500">{t("Products, storage locations and stock levels")}</p>
        </div>
        {addButton && (
          <button onClick={addButton[1]} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
            <Plus size={16} /> {addButton[0]}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("Products")} value={products.length.toLocaleString()} />
        <Stat label={t("Units in stock")} value={stock.reduce((n, s) => n + s.quantity, 0).toLocaleString()} />
        <Stat label={t("Pallets in stock")} value={totalPallets.toLocaleString()} />
        <Stat label={t("Locations in use")} value={t('{used} / {total}', { used: usedLocations, total: locations.length })} />
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => param('tab', k === 'stock' ? '' : k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>
            {l}
          </button>
        ))}
      </div>

      {tab !== 'locations' && (
        <div className="flex flex-wrap gap-3">
          <input value={q} onChange={(e) => param('q', e.target.value)} placeholder={t("Search SKU, product or customer")} className={search} />
          <ScanButton title={t("Find a product")} onCode={(code) => {
            const p = findProductByCode(products, code)
            if (!p) return { error: t('No product with code {code}', { code }) }
            param('q', p.sku)
            return `${p.sku} · ${p.name}`
          }} />
          {tab === 'stock' && (
            <select value={wid} onChange={(e) => param('warehouse', e.target.value)} className={select} aria-label={t("Warehouse")}>
              <option value="">{t("All warehouses")}</option>
              {tracked.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          )}
        </div>
      )}

      {tab === 'stock' && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[860px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className={th}>{t("Product")}</th><th className={th}>{t("Customer")}</th><th className={th}>{t("Warehouse")}</th>
                <th className={th}>{t("Location")}</th><th className={th}>{t("Lot")}</th><th className={`${th} text-end`}>{t("Quantity")}</th><th className={`${th} text-end`}>{t("Pallets")}</th><th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stockRows.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`/inventory/products/${s.productId}`} className="font-medium text-brand-700 hover:underline"><bdi>{s.product.sku}</bdi></Link>
                    <div className="text-xs text-slate-500"><bdi>{s.product.name}</bdi></div>
                  </td>
                  <td className="px-4 py-3 text-slate-600"><bdi>{ix.customer.get(s.product.customerId)?.name || s.product.customerId}</bdi></td>
                  <td className="px-4 py-3 text-slate-600"><bdi>{ix.warehouse.get(s.location.warehouseId)?.name}</bdi></td>
                  <td className="px-4 py-3 font-medium text-ink"><bdi>{s.location.code}</bdi></td>
                  <td className="px-4 py-3"><Lot lot={s.lot} expiresOn={s.expiresOn} /></td>
                  <td className="tabular px-4 py-3 text-end text-ink">{s.quantity.toLocaleString()} <span className="text-xs text-slate-500">{t(s.product.unit)}</span></td>
                  <td className="tabular px-4 py-3 text-end text-slate-600">{palletsOf(s.quantity, s.product).toLocaleString()}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-end">
                    <IconButton label={t('Adjust {name}', { name: `${s.product.sku} ${s.location.code}` })} onClick={() => setModal({ kind: 'adjust', row: s })}><Pencil size={15} /></IconButton>
                    <IconButton label={t('Move {name}', { name: `${s.product.sku} ${s.location.code}` })} onClick={() => setModal({ kind: 'move', row: s })}><ArrowRightLeft size={15} /></IconButton>
                  </td>
                </tr>
              ))}
              {!stockRows.length && (
                <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                  {stock.length ? t("No stock matches.") : t("No stock yet. Add products and storage locations, then add stock.")}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'products' && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[860px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className={th}>{t("SKU")}</th><th className={th}>{t("Name")}</th><th className={th}>{t("Customer")}</th><th className={th}>{t("Unit")}</th>
                <th className={`${th} text-end`}>{t("Units per pallet")}</th><th className={`${th} text-end`}>{t("In stock")}</th><th className={`${th} text-end`}>{t("Locations")}</th><th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.filter(match).map((p) => {
                const rows = stock.filter((s) => s.productId === p.id)
                const qty = rows.reduce((n, s) => n + s.quantity, 0)
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><Link to={`/inventory/products/${p.id}`} className="font-medium text-brand-700 hover:underline"><bdi>{p.sku}</bdi></Link></td>
                    <td className="px-4 py-3 text-ink"><bdi>{p.name}</bdi>{p.barcode && <div className="text-xs text-slate-500"><bdi>{p.barcode}</bdi></div>}</td>
                    <td className="px-4 py-3 text-slate-600"><bdi>{ix.customer.get(p.customerId)?.name || p.customerId}</bdi></td>
                    <td className="px-4 py-3 text-slate-600">{t(p.unit)}</td>
                    <td className="tabular px-4 py-3 text-end text-slate-600">{p.unitsPerPallet.toLocaleString()}</td>
                    <td className={`tabular px-4 py-3 text-end ${qty ? 'text-ink' : 'text-slate-400'}`}>{qty.toLocaleString()}</td>
                    <td className="tabular px-4 py-3 text-end text-slate-600">{rows.length}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-end">
                      <IconButton label={t('Edit {name}', { name: p.sku })} onClick={() => setModal({ kind: 'product', initial: p })}><Pencil size={15} /></IconButton>
                      <IconButton danger label={t('Delete {name}', { name: p.sku })} disabledReason={rows.length || receiptLines.some((l) => l.productId === p.id) ? t("Has stock or receipts: cannot delete") : null}
                        onClick={() => setModal({ kind: 'deleteProduct', item: p })}><Trash2 size={15} /></IconButton>
                    </td>
                  </tr>
                )
              })}
              {!products.filter(match).length && (
                <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">{products.length ? t("No products match.") : t("No products yet.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'locations' && (
        <>
          <select value={locWarehouse} onChange={(e) => param('warehouse', e.target.value)} className={select} aria-label={t("Warehouse")}>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[720px] text-start text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className={th}>{t("Location")}</th><th className={`${th} text-end`}>{t("Capacity (pallets)")}</th><th className={`${th} text-end`}>{t("Pallets in use")}</th>
                  <th className={th}>{t("Fill")}</th><th className={`${th} text-end`}>{t("Products")}</th><th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {locations.filter((l) => l.warehouseId === locWarehouse).sort((a, b) => a.code.localeCompare(b.code)).map((l) => {
                  const used = locationPallets(data, l.id)
                  const pct = Math.round((used / l.capacityPallets) * 100)
                  const items = stock.filter((s) => s.locationId === l.id).length
                  return (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-ink"><bdi>{l.code}</bdi></td>
                      <td className="tabular px-4 py-3 text-end text-slate-600">{l.capacityPallets.toLocaleString()}</td>
                      <td className="tabular px-4 py-3 text-end text-slate-600">{used.toLocaleString()}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-28 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${pct > 100 ? 'bg-rose-500' : pct >= 90 ? 'bg-amber-500' : 'bg-brand-500'}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
                          <span className="tabular text-xs text-slate-500">{pct}%</span>
                        </div>
                      </td>
                      <td className="tabular px-4 py-3 text-end text-slate-600">{items}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-end">
                        {admin && (
                          <>
                            <IconButton label={t('Edit {name}', { name: l.code })} onClick={() => setModal({ kind: 'editLocation', item: l })}><Pencil size={15} /></IconButton>
                            <IconButton danger label={t('Delete {name}', { name: l.code })} disabledReason={items ? t("Holds stock: cannot delete") : null}
                              onClick={() => setModal({ kind: 'deleteLocation', item: l })}><Trash2 size={15} /></IconButton>
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {!locations.some((l) => l.warehouseId === locWarehouse) && (
                  <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                    {warehouses.length ? t("No storage locations in this warehouse. Add locations to track its stock.") : t("Add a warehouse first.")}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {modal?.kind === 'product' && (
        <Modal title={modal.initial ? t('Edit product {sku}', { sku: modal.initial.sku }) : t("Add product")} onClose={close}><ProductForm initial={modal.initial} onDone={close} /></Modal>
      )}
      {modal?.kind === 'stock' && <Modal title={t("Add stock")} onClose={close}><StockForm mode="add" onDone={close} /></Modal>}
      {modal?.kind === 'adjust' && (
        <Modal title={t("Adjust stock")} onClose={close}><StockForm mode="set" productId={modal.row.productId} locationId={modal.row.locationId} lot={modal.row.lot} onDone={close} /></Modal>
      )}
      {modal?.kind === 'move' && <Modal title={t("Move stock")} onClose={close}><MoveForm productId={modal.row.productId} fromLoc={modal.row.locationId} lot={modal.row.lot} onDone={close} /></Modal>}
      {modal?.kind === 'locations' && (
        <Modal title={t("Add locations")} onClose={close}>
          <LocationsForm warehouseId={locWarehouse} onDone={(w) => { close(); if (w) param('warehouse', w) }} />
        </Modal>
      )}
      {modal?.kind === 'editLocation' && <Modal title={t('Edit {name}', { name: modal.item.code })} onClose={close}><LocationEditForm location={modal.item} onDone={close} /></Modal>}
      {modal?.kind === 'deleteProduct' && (
        <Confirm title={t("Delete product")} message={t('Delete {name}?', { name: `${modal.item.sku} · ${modal.item.name}` })} confirmLabel={t("Delete")}
          onConfirm={() => deleteProduct(modal.item.id)} onClose={close} />
      )}
      {modal?.kind === 'deleteLocation' && (
        <Confirm title={t("Delete location")} message={t('Delete {name}?', { name: modal.item.code })} confirmLabel={t("Delete")}
          onConfirm={() => deleteLocation(modal.item.id)} onClose={close} />
      )}
    </div>
  )
}
