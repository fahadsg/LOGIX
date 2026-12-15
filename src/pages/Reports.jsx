import { Link, useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { daysUntil, expiringStock, lowStock, productTotal, slowMovers, warehouseOf } from '../data/inventory.js'
import { fmtDate } from '../data/mock.js'
import MovementTable from '../components/MovementTable.jsx'
import Lot from '../components/Lot.jsx'
import { useT } from '../i18n/index.jsx'

const select = 'rounded-md border border-slate-200 bg-white px-3 py-2 text-sm'
const th = 'px-4 py-3 font-medium'
const REASONS = ['receipt', 'shipment', 'move', 'adjust', 'count']

// Rows → CSV download (Excel opens it; the BOM keeps Arabic readable).
function downloadCsv(name, header, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = '﻿' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

const Csv = ({ onClick }) => {
  const { t } = useT()
  return <button onClick={onClick} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Download size={14} /> {t("Export CSV")}</button>
}

export default function Reports() {
  const { t } = useT()
  const data = useData()
  const { products, locations, warehouses, customers, movements } = data
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'movements'
  const param = (k, v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })
  const product = (id) => products.find((p) => p.id === id)
  const customer = (id) => customers.find((c) => c.id === id)?.name || id
  const code = (id) => locations.find((l) => l.id === id)?.code || id
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id

  // movements
  const q = (params.get('q') || '').toLowerCase()
  const reason = params.get('reason') || ''
  const wid = params.get('warehouse') || ''
  const from = params.get('from') || ''
  const to = params.get('to') || ''
  const moves = movements.filter((m) => (!reason || m.reason === reason) && (!wid || warehouseOf(m.locationId) === wid)
    && (!from || m.at.slice(0, 10) >= from) && (!to || m.at.slice(0, 10) <= to)
    && (!q || `${product(m.productId)?.sku || ''} ${product(m.productId)?.name || ''} ${m.ref || ''}`.toLowerCase().includes(q)))
  const totalIn = moves.filter((m) => m.delta > 0).reduce((n, m) => n + m.delta, 0)
  const totalOut = moves.filter((m) => m.delta < 0).reduce((n, m) => n - m.delta, 0)

  const days = Number(params.get('days')) || (tab === 'expiry' ? 60 : 30)
  const slow = slowMovers(data, days)
  const expiring = expiringStock(data, days)
  const low = lowStock(data)

  const tabs = [['movements', t('Movements')], ['slow', t('Slow movers')], ['expiry', t('Expiry')], ['low', t('Low stock')]]
  const dayChoice = (opts) => (
    <select value={days} onChange={(e) => param('days', e.target.value)} className={select} aria-label={t("Period")}>
      {opts.map((d) => <option key={d} value={d}>{t('{n} days', { n: d })}</option>)}
    </select>
  )

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">{t("Warehouse reports")}</h1>
        <p className="text-sm text-slate-500">{t("Stock movements, slow movers, expiry and low stock")}</p>
      </div>
      <div className="flex gap-1 border-b border-slate-200">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setParams(k === 'movements' ? {} : { tab: k }, { replace: true })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>{l}</button>
        ))}
      </div>

      {tab === 'movements' && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <input value={params.get('q') || ''} onChange={(e) => param('q', e.target.value)} placeholder={t("Search SKU, product or reference")}
              className="w-full max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-sm" />
            <select value={reason} onChange={(e) => param('reason', e.target.value)} className={select} aria-label={t("Reason")}>
              <option value="">{t("All reasons")}</option>
              {REASONS.map((r) => <option key={r} value={r}>{t(`movement:${r}`)}</option>)}
            </select>
            <select value={wid} onChange={(e) => param('warehouse', e.target.value)} className={select} aria-label={t("Warehouse")}>
              <option value="">{t("All warehouses")}</option>
              {warehouses.filter((w) => locations.some((l) => l.warehouseId === w.id)).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <label className="text-xs text-slate-500">{t("From")}<input type="date" value={from} onChange={(e) => param('from', e.target.value)} className={`${select} block`} /></label>
            <label className="text-xs text-slate-500">{t("To")}<input type="date" value={to} onChange={(e) => param('to', e.target.value)} className={`${select} block`} /></label>
            <Csv onClick={() => downloadCsv('movements.csv', ['When', 'SKU', 'Product', 'Location', 'Lot', 'Change', 'Reason', 'Reference'],
              moves.map((m) => [m.at, product(m.productId)?.sku, product(m.productId)?.name, code(m.locationId), m.lot, m.delta, m.reason, m.ref]))} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[[t('Movements'), moves.length.toLocaleString()], [t('Units in'), totalIn.toLocaleString()], [t('Units out'), totalOut.toLocaleString()]].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-sm text-slate-500">{k}</div><div className="tabular mt-1 text-xl font-semibold text-ink">{v}</div></div>
            ))}
          </div>
          <MovementTable rows={moves.slice(0, 300)} locations={locations} products={products} />
          {moves.length > 300 && <p className="text-xs text-slate-500">{t('Showing the latest 300 of {n}. Export CSV for all of them.', { n: moves.length.toLocaleString() })}</p>}
        </>
      )}

      {tab === 'slow' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">{t("In stock but not shipped in")}</span>{dayChoice([30, 60, 90])}
            <Csv onClick={() => downloadCsv('slow-movers.csv', ['SKU', 'Product', 'Customer', 'In stock', 'Last shipped'], slow.map((r) => [r.product.sku, r.product.name, customer(r.product.customerId), r.quantity, r.lastOut || '']))} />
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table aria-label={t("Slow movers")} className="w-full min-w-[640px] text-start text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className={th}>{t("Product")}</th><th className={th}>{t("Customer")}</th><th className={`${th} text-end`}>{t("In stock")}</th><th className={th}>{t("Last shipped")}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slow.map((r) => (
                  <tr key={r.product.id}>
                    <td className="px-4 py-3"><Link to={`/inventory/products/${r.product.id}`} className="font-medium text-brand-700 hover:underline"><bdi>{r.product.sku}</bdi></Link><div className="text-xs text-slate-500"><bdi>{r.product.name}</bdi></div></td>
                    <td className="px-4 py-3 text-slate-600"><bdi>{customer(r.product.customerId)}</bdi></td>
                    <td className="tabular px-4 py-3 text-end text-ink">{r.quantity.toLocaleString()}</td>
                    <td className="px-4 py-3 text-slate-600">{r.lastOut ? fmtDate(r.lastOut) : t("Not in the history")}</td>
                  </tr>
                ))}
                {!slow.length && <tr><td colSpan={4} className="px-4 py-12 text-center text-slate-500">{t("Everything in stock has shipped in this period.")}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'expiry' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">{t("Expired, or expiring within")}</span>{dayChoice([30, 60, 90, 180])}
            <Csv onClick={() => downloadCsv('expiry.csv', ['SKU', 'Product', 'Customer', 'Warehouse', 'Location', 'Lot', 'Expires', 'Quantity'],
              expiring.map((s) => [product(s.productId)?.sku, product(s.productId)?.name, customer(product(s.productId)?.customerId), whName(warehouseOf(s.locationId)), code(s.locationId), s.lot, s.expiresOn, s.quantity]))} />
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table aria-label={t("Expiry")} className="w-full min-w-[760px] text-start text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className={th}>{t("Product")}</th><th className={th}>{t("Customer")}</th><th className={th}>{t("Warehouse")}</th><th className={th}>{t("Location")}</th><th className={th}>{t("Lot")}</th><th className={`${th} text-end`}>{t("Days left")}</th><th className={`${th} text-end`}>{t("Quantity")}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expiring.map((s) => {
                  const p = product(s.productId)
                  const left = daysUntil(s.expiresOn)
                  return (
                    <tr key={s.id}>
                      <td className="px-4 py-3"><Link to={`/inventory/products/${s.productId}`} className="font-medium text-brand-700 hover:underline"><bdi>{p?.sku}</bdi></Link><div className="text-xs text-slate-500"><bdi>{p?.name}</bdi></div></td>
                      <td className="px-4 py-3 text-slate-600"><bdi>{customer(p?.customerId)}</bdi></td>
                      <td className="px-4 py-3 text-slate-600"><bdi>{whName(warehouseOf(s.locationId))}</bdi></td>
                      <td className="px-4 py-3 font-medium text-ink"><bdi>{code(s.locationId)}</bdi></td>
                      <td className="px-4 py-3"><Lot lot={s.lot} expiresOn={s.expiresOn} /></td>
                      <td className={`tabular px-4 py-3 text-end font-medium ${left < 0 ? 'text-rose-700' : 'text-amber-700'}`}>{left < 0 ? t("Expired") : left.toLocaleString()}</td>
                      <td className="tabular px-4 py-3 text-end text-ink">{s.quantity.toLocaleString()}</td>
                    </tr>
                  )
                })}
                {!expiring.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">{t("Nothing expires in this period.")}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">{t("Expired lots are never put on a pick list.")}</p>
        </>
      )}

      {tab === 'low' && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table aria-label={t("Low stock")} className="w-full min-w-[640px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className={th}>{t("Product")}</th><th className={th}>{t("Customer")}</th><th className={`${th} text-end`}>{t("In stock")}</th><th className={`${th} text-end`}>{t("Reorder level")}</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {low.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3"><Link to={`/inventory/products/${p.id}`} className="font-medium text-brand-700 hover:underline"><bdi>{p.sku}</bdi></Link><div className="text-xs text-slate-500"><bdi>{p.name}</bdi></div></td>
                  <td className="px-4 py-3 text-slate-600"><bdi>{customer(p.customerId)}</bdi></td>
                  <td className="tabular px-4 py-3 text-end font-medium text-rose-700">{productTotal(data, p.id).toLocaleString()}</td>
                  <td className="tabular px-4 py-3 text-end text-slate-600">{p.reorderLevel.toLocaleString()}</td>
                </tr>
              ))}
              {!low.length && <tr><td colSpan={4} className="px-4 py-12 text-center text-slate-500">{t("No product is at or below its reorder level. Set reorder levels on products.")}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
