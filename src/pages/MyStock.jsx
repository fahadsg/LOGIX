import { activeInvoices } from '../data/zatca.js'
import { Link } from 'react-router-dom'
import { PackageOpen } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { customerPallets, OPEN_ORDER, palletsOf, warehouseOf } from '../data/inventory.js'
import { fmtDay } from '../data/mock.js'
import { useT } from '../i18n/index.jsx'

// Customer portal: what the customer has in our warehouses, what is on its way out, and storage used.
export default function MyStock() {
  const { t } = useT()
  const { user } = useAuth()
  const data = useData()
  const { products, stock, warehouses, orders, orderLines, storageDays, invoices } = data
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id

  const onOrder = new Map() // `${product}|${warehouse}` → units in open orders
  for (const o of orders.filter((x) => OPEN_ORDER.includes(x.status)))
    for (const l of orderLines.filter((x) => x.orderId === o.id)) onOrder.set(`${l.productId}|${o.warehouseId}`, (onOrder.get(`${l.productId}|${o.warehouseId}`) || 0) + l.quantity)

  const rows = new Map()
  for (const s of stock) {
    const k = `${s.productId}|${warehouseOf(s.locationId)}`
    const r = rows.get(k) || { productId: s.productId, warehouseId: warehouseOf(s.locationId), quantity: 0, pallets: 0 }
    r.quantity += s.quantity
    r.pallets += palletsOf(s.quantity, products.find((p) => p.id === s.productId))
    rows.set(k, r)
  }
  const list = [...rows.values()].map((r) => ({ ...r, product: products.find((p) => p.id === r.productId), onOrder: onOrder.get(`${r.productId}|${r.warehouseId}`) || 0 }))
    .sort((a, b) => (a.product?.sku || '').localeCompare(b.product?.sku || '') || a.warehouseId.localeCompare(b.warehouseId))

  const lastTo = activeInvoices(invoices).reduce((m, i) => (i.periodTo && i.periodTo > m ? i.periodTo : m), '')
  const days = storageDays.filter((s) => s.day > lastTo)
  const palletDays = days.reduce((n, s) => n + s.pallets, 0)
  const units = list.reduce((n, r) => n + r.quantity, 0)
  const openOrders = orders.filter((o) => OPEN_ORDER.includes(o.status)).length

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t("My stock")}</h1>
          <p className="text-sm text-slate-500">{t("Your goods in our warehouses")}</p>
        </div>
        <Link to="/orders/new" className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
          <PackageOpen size={16} /> {t("Request a dispatch")}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          [t('Units in stock'), units.toLocaleString(), t('{n} products', { n: new Set(list.map((r) => r.productId)).size })],
          [t('Pallets stored'), customerPallets(data, user.customerId).toLocaleString(), t('Now')],
          [t('Storage since last invoice'), t('{n} pallet-days', { n: palletDays.toLocaleString() }), days.length ? t('From {date}', { date: fmtDay(days.reduce((m, s) => (s.day < m ? s.day : m), days[0].day)) }) : '—'],
          [t('Open orders'), openOrders, <Link key="l" to="/orders" className="text-brand-700 hover:underline">{t("View orders")}</Link>],
        ].map(([k, v, n]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">{k}</div>
            <div className="tabular mt-1 text-2xl font-semibold text-ink">{v}</div>
            <div className="text-xs text-slate-500">{n}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-start text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {[t('Product'), t('Warehouse'), t('In stock'), t('Pallets'), t('On open orders'), t('Free to request')].map((h, i) => (
                <th key={i} className={`px-4 py-3 font-medium ${i >= 2 ? 'text-end' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((r) => (
              <tr key={`${r.productId}|${r.warehouseId}`}>
                <td className="px-4 py-3"><bdi className="font-medium text-ink">{r.product?.sku}</bdi><div className="text-xs text-slate-500"><bdi>{r.product?.name}</bdi></div></td>
                <td className="px-4 py-3 text-slate-600"><bdi>{whName(r.warehouseId)}</bdi></td>
                <td className="tabular px-4 py-3 text-end text-ink">{r.quantity.toLocaleString()}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{r.pallets.toLocaleString()}</td>
                <td className="tabular px-4 py-3 text-end text-slate-600">{r.onOrder ? r.onOrder.toLocaleString() : '—'}</td>
                <td className="tabular px-4 py-3 text-end font-medium text-ink">{Math.max(0, r.quantity - r.onOrder).toLocaleString()}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500">{t("You have no goods in our warehouses yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
