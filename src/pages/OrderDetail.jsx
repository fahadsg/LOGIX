import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, CheckCheck, Printer, ListChecks, Truck } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can } from '../data/roles.js'
import { availableQty, findProductByCode, isOrderLate, onHand, OPEN_ORDER, stockId } from '../data/inventory.js'
import ScanButton from '../components/Scanner.jsx'
import Lot from '../components/Lot.jsx'
import { fmtDateTime, fmtDay } from '../data/mock.js'
import OrderBadge from '../components/OrderBadge.jsx'
import Confirm from '../components/Confirm.jsx'
import { useT } from '../i18n/index.jsx'

const cell = 'w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-end text-sm tabular outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
const toInt = (v) => (String(v).trim() === '' ? 0 : Number(v))
const btn = 'inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40'

export default function OrderDetail() {
  const { t, dir } = useT()
  const { id } = useParams()
  const data = useData()
  const { orders, orderLines, picks, products, locations, customers, warehouses, shipments, startPicking, releasePicking, savePicked, shipOrder, cancelOrder } = data
  const { user } = useAuth()
  const staff = can(user, 'inventory')
  const o = orders.find((x) => x.id === id)
  const lines = orderLines.filter((l) => l.orderId === id)
  const lineById = new Map(lines.map((l) => [l.id, l]))
  const saved = picks.filter((p) => lineById.has(p.lineId))
  const [edits, setEdits] = useState({})
  const [err, setErr] = useState({})
  const [confirm, setConfirm] = useState(null)
  const [notice, setNotice] = useState(null)

  if (!o) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-slate-600">{t('Order {id} was not found.', { id })}</p>
        <Link to="/orders" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">{t("Back to orders")}</Link>
      </div>
    )
  }
  const picking = o.status === 'Picking'
  const product = (pid) => products.find((p) => p.id === pid)
  const code = (lid) => locations.find((l) => l.id === lid)?.code || lid
  const code_ = code
  const name = (list, x) => list.find((y) => y.id === x)?.name || x
  const rows = saved.map((p) => ({ ...p, pickedQty: edits[p.id] ?? p.pickedQty, line: lineById.get(p.lineId) }))
    .sort((a, b) => code(a.locationId).localeCompare(code(b.locationId)) || a.lineId.localeCompare(b.lineId))
  const listedFor = (lid) => saved.filter((p) => p.lineId === lid).reduce((n, p) => n + p.quantity, 0)
  const pickedFor = (lid) => rows.filter((p) => p.lineId === lid).reduce((n, p) => n + toInt(p.pickedQty), 0)
  const shipment = o.shipmentId && shipments.find((s) => s.id === o.shipmentId)
  const units = lines.reduce((n, l) => n + l.quantity, 0)

  const setEdit = (pid, v) => { setEdits({ ...edits, [pid]: v }); setNotice(null) }
  const asEdits = () => rows.map((p) => ({ id: p.id, pickedQty: toInt(p.pickedQty) }))
  const validate = (forShipping) => {
    const x = {}
    for (const p of rows) {
      const n = toInt(p.pickedQty)
      if (!Number.isInteger(n) || n < 0) x[p.id] = t('Whole number, 0 or more')
      else if (n > p.quantity) x[p.id] = t('More than listed')
    }
    if (forShipping && !Object.keys(x).length && !rows.some((p) => toInt(p.pickedQty) > 0)) x.all = t('Enter the picked quantities first')
    setErr(x)
    return !Object.keys(x).length
  }
  // Scanning a product's barcode picks one more unit from the first of its pick rows still open.
  const scanPick = (code) => {
    const p = findProductByCode(products, code)
    const row = p && rows.find((r) => r.line.productId === p.id && toInt(r.pickedQty) < r.quantity)
    if (!row) return { error: !p ? t('No product with code {code}', { code }) : rows.some((r) => r.line.productId === p.id) ? t('{sku} is fully picked', { sku: p.sku }) : t('{sku} is not on this order', { sku: p.sku }) }
    const n = toInt(row.pickedQty) + 1
    setEdit(row.id, n)
    return t('{sku} at {code}: {n} of {total}', { sku: p.sku, code: code_(row.locationId), n, total: row.quantity })
  }
  const pickAll = () => setEdits(Object.fromEntries(rows.map((p) => [p.id, p.quantity])))
  const save = async () => {
    if (!validate(false)) return
    if ((await savePicked(o.id, asEdits())) !== false) setNotice(t("Picking saved."))
  }
  const askShip = () => {
    if (!validate(true)) return
    const picked = rows.reduce((n, p) => n + toInt(p.pickedQty), 0)
    setConfirm({ picked, short: units - picked })
  }
  const start = async () => {
    const ok = await startPicking(o.id)
    if (ok === null) setNotice(t("Nothing to pick: none of these products is in stock in this warehouse."))
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to="/orders" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink print:hidden"><ArrowLeft size={15} className="rtl:rotate-180" /> {t("Orders")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-ink">{t('Order {id}', { id: o.id })}</h1>
            <OrderBadge status={o.status} />
            {isOrderLate(o) && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">{t("Late")}</span>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {staff && <><Link to={`/customers/${o.customerId}`} className="text-brand-700 hover:underline"><bdi>{name(customers, o.customerId)}</bdi></Link>{' · '}</>}<bdi>{name(warehouses, o.warehouseId)}</bdi>{dir === 'rtl' ? ' ← ' : ' → '}{t(o.destination)}
          </p>
        </div>
        {(staff ? OPEN_ORDER.includes(o.status) : o.status === 'Open') && (
          <div className="flex gap-2 print:hidden">
            {o.status === 'Open' && <Link to={`/orders/${o.id}/edit`} className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Pencil size={14} /> {t("Edit")}</Link>}
            <button onClick={() => setConfirm({ cancel: true })} className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50">{t("Cancel order")}</button>
          </div>
        )}
      </div>

      <dl className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3 lg:grid-cols-6">
        {[
          [t('Required by'), fmtDay(o.requiredAt)],
          [t('Ship to'), o.shipTo ? <bdi>{o.shipTo}</bdi> : '—'],
          [t('Customer reference'), o.reference ? <bdi>{o.reference}</bdi> : '—'],
          [t('Units'), units.toLocaleString()],
          [t('Outbound shipment'), shipment ? <Link to={`/shipments/${shipment.id}`} className="text-brand-700 hover:underline">{shipment.id}</Link> : (o.shipmentId || '—')],
          [o.status === 'Shipped' ? t('Shipped') : t('Created'), fmtDateTime(o.shippedAt || o.createdAt)],
        ].map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 font-medium text-ink">{v}</dd></div>)}
        {o.notes && <div className="sm:col-span-3 lg:col-span-6"><dt className="text-xs text-slate-500">{t("Notes")}</dt><dd className="mt-0.5 text-ink">{o.notes}</dd></div>}
      </dl>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
          <h2 className="me-auto text-sm font-semibold text-ink">{t("Products")}</h2>
          {staff && o.status === 'Open' && (
            <button onClick={start} className="inline-flex items-center gap-1 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 print:hidden"><ListChecks size={14} /> {t("Create pick list")}</button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {[t('Product'), t('Ordered'), ...(o.status === 'Open' ? [staff ? t('Available') : t('In stock')] : staff ? [t('On pick list'), t('Picked')] : [])].map((h, i) => (
                  <th key={i} className={`px-4 py-3 font-medium ${i ? 'text-end' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l) => {
                const p = product(l.productId)
                const listed = listedFor(l.id)
                const avail = o.status !== 'Open' ? null : staff ? availableQty(data, o.warehouseId, l.productId, o.id) : onHand(data, o.warehouseId, l.productId)
                const short = o.status === 'Open' ? Math.max(0, l.quantity - avail) : picking ? l.quantity - listed : 0
                return (
                  <tr key={l.id}>
                    <td className="px-4 py-3">
                      <Link to={`/inventory/products/${l.productId}`} className="font-medium text-brand-700 hover:underline"><bdi>{p?.sku || l.productId}</bdi></Link>
                      <div className="text-xs text-slate-500"><bdi>{p?.name}</bdi></div>
                    </td>
                    <td className="tabular px-4 py-3 text-end text-slate-600">{l.quantity.toLocaleString()}</td>
                    {(o.status === 'Open' || staff) && (
                      <td className="tabular px-4 py-3 text-end text-slate-600">
                        {(o.status === 'Open' ? avail : listed).toLocaleString()}
                        {short > 0 && <div className="text-xs font-medium text-amber-700">{t('Short {n}', { n: short.toLocaleString() })}</div>}
                      </td>
                    )}
                    {staff && o.status !== 'Open' && <td className="tabular px-4 py-3 text-end text-slate-600">{o.status === 'Cancelled' ? '—' : pickedFor(l.id).toLocaleString()}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {rows.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
            <h2 className="me-auto text-sm font-semibold text-ink">{t("Pick list")}</h2>
            {picking && (
              <div className="flex flex-wrap gap-2 print:hidden">
                <ScanButton title={t("Scan picked goods")} onCode={scanPick} />
                <button onClick={pickAll} className={btn}><CheckCheck size={14} /> {t("Picked as listed")}</button>
                <button onClick={() => window.print()} className={btn}><Printer size={14} /> {t("Print")}</button>
                <button onClick={() => setConfirm({ release: true })} className={btn}>{t("Release pick list")}</button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-start text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {[t('Location'), t('Product'), t('Lot'), t('To pick'), t('Picked')].map((h, i) => (
                    <th key={i} className={`px-4 py-3 font-medium ${i >= 3 ? 'text-end' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((pk) => {
                  const p = product(pk.line.productId)
                  return (
                    <tr key={pk.id} className="align-top">
                      <td className="px-4 py-3 font-semibold text-ink"><bdi>{code(pk.locationId)}</bdi></td>
                      <td className="px-4 py-3"><bdi className="font-medium text-ink">{p?.sku}</bdi><div className="text-xs text-slate-500"><bdi>{p?.name}</bdi></div></td>
                      <td className="px-4 py-3"><Lot lot={pk.lot} expiresOn={data.stock.find((st) => st.id === stockId(pk.line.productId, pk.locationId, pk.lot))?.expiresOn} /></td>
                      <td className="tabular px-4 py-3 text-end text-slate-600">{pk.quantity.toLocaleString()}</td>
                      <td className="px-4 py-3 text-end">
                        {picking
                          ? <input type="number" min="0" max={pk.quantity} className={cell} value={pk.pickedQty} onChange={(e) => setEdit(pk.id, e.target.value)}
                              aria-label={t('Picked {sku} at {code}', { sku: p?.sku, code: code(pk.locationId) })} />
                          : <span className="tabular">{toInt(pk.pickedQty).toLocaleString()}</span>}
                        {err[pk.id] && <div className="mt-1 text-xs text-rose-600">{err[pk.id]}</div>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {picking && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 print:hidden">
              {err.all && <span className="me-auto text-sm text-rose-600">{err.all}</span>}
              {notice && <span className="me-auto text-sm text-emerald-700">{notice}</span>}
              <button onClick={save} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Save picking")}</button>
              <button onClick={askShip} className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Truck size={15} /> {t("Ship order")}</button>
            </div>
          )}
        </section>
      )}
      {!picking && notice && <p className="text-sm text-amber-700">{notice}</p>}

      {confirm?.cancel && (
        <Confirm title={t("Cancel order")} message={t('Cancel {id}? Reserved stock is released.', { id: o.id })} confirmLabel={t("Cancel order")}
          onConfirm={() => cancelOrder(o.id)} onClose={() => setConfirm(null)} />
      )}
      {confirm?.release && (
        <Confirm title={t("Release pick list")} message={t("The reserved stock is freed and the order goes back to open.")} confirmLabel={t("Release pick list")}
          onConfirm={() => { setEdits({}); return releasePicking(o.id) }} onClose={() => setConfirm(null)} />
      )}
      {confirm && confirm.picked != null && (
        <Confirm title={t("Ship order")} confirmLabel={t("Ship order")} onClose={() => setConfirm(null)}
          onConfirm={async () => { if (await shipOrder(o.id, asEdits())) setEdits({}) }}
          message={[
            t('{n} units leave stock and a shipment to {city} is created.', { n: confirm.picked.toLocaleString(), city: t(o.destination) }),
            confirm.short > 0 ? t('{n} units are not picked and will not be sent.', { n: confirm.short.toLocaleString() }) : null,
            t("This cannot be undone."),
          ].filter(Boolean).join(' ')} />
      )}
    </div>
  )
}
