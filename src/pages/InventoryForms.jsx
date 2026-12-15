import { useState } from 'react'
import { useData } from '../data/store.jsx'
import { UNITS } from '../data/mock.js'
import { bayCodes, locationId, locationPallets, palletsOf, stockId } from '../data/inventory.js'
import Field, { FormButtons, inputClass as input } from '../components/Field.jsx'
import { useT } from '../i18n/index.jsx'

const num = (v) => (String(v).trim() === '' ? NaN : Number(v))
const isInt = (v, min) => Number.isInteger(num(v)) && num(v) >= min

export function ProductForm({ initial, onDone }) {
  const { t } = useT()
  const { products, customers, saveProduct } = useData()
  const [f, setF] = useState(() => ({ customerId: customers[0]?.id || '', sku: '', name: '', unit: 'Carton', unitsPerPallet: 1, weightKg: '', barcode: '', reorderLevel: '', trackLots: false, ...initial }))
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    const sku = f.sku.trim().toUpperCase()
    if (!f.customerId) x.customerId = t('Choose a customer')
    if (!sku) x.sku = t('SKU is required')
    else if (products.some((p) => p.id !== f.id && p.customerId === f.customerId && p.sku === sku)) x.sku = t('This customer already has this SKU')
    if (!f.name.trim()) x.name = t('Name is required')
    if (!isInt(f.unitsPerPallet, 1)) x.unitsPerPallet = t('Whole number, 1 or more')
    if (f.weightKg !== '' && f.weightKg != null && !(num(f.weightKg) >= 0)) x.weightKg = t('Must be 0 or more')
    const barcode = (f.barcode || '').trim() || null
    if (barcode && products.some((p) => p.id !== f.id && p.barcode === barcode)) x.barcode = t('Another product has this barcode')
    if (f.reorderLevel !== '' && f.reorderLevel != null && !isInt(f.reorderLevel, 0)) x.reorderLevel = t('Whole number, 0 or more')
    setErr(x)
    if (Object.keys(x).length) return
    const id = await saveProduct({
      ...f, sku, name: f.name.trim(), unitsPerPallet: num(f.unitsPerPallet),
      weightKg: f.weightKg === '' || f.weightKg == null ? null : num(f.weightKg),
      barcode, reorderLevel: f.reorderLevel === '' || f.reorderLevel == null ? null : num(f.reorderLevel), trackLots: !!f.trackLots,
    })
    if (id) onDone(id)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("Customer")} error={err.customerId}>
        <select className={input} value={f.customerId} onChange={set('customerId')} disabled={!!initial?.id}>
          {!customers.length && <option value="">{t("Add a customer first")}</option>}
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("SKU")} error={err.sku}><input className={input} value={f.sku} onChange={set('sku')} dir="ltr" autoFocus /></Field>
        <Field label={t("Name")} error={err.name}><input className={input} value={f.name} onChange={set('name')} /></Field>
        <Field label={t("Unit")}>
          <select className={input} value={f.unit} onChange={set('unit')}>{UNITS.map((u) => <option key={u} value={u}>{t(u)}</option>)}</select>
        </Field>
        <Field label={t("Units per pallet")} error={err.unitsPerPallet}><input type="number" min="1" className={input} value={f.unitsPerPallet} onChange={set('unitsPerPallet')} /></Field>
        <Field label={t("Weight per unit (kg)")} error={err.weightKg}><input type="number" min="0" step="0.1" className={input} value={f.weightKg ?? ''} onChange={set('weightKg')} /></Field>
        <Field label={t("Barcode")} error={err.barcode} hint={t("EAN or UPC on the goods, for scanning")}><input className={input} value={f.barcode ?? ''} onChange={set('barcode')} dir="ltr" inputMode="numeric" /></Field>
        <Field label={t("Reorder level")} error={err.reorderLevel} hint={t("Alert when stock falls to this")}><input type="number" min="0" className={input} value={f.reorderLevel ?? ''} onChange={set('reorderLevel')} /></Field>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" className="mt-0.5" checked={!!f.trackLots} onChange={(e) => setF({ ...f, trackLots: e.target.checked })} />
        <span><span className="font-medium">{t("Track lots and expiry dates")}</span><span className="block text-xs text-slate-500">{t("Each receipt needs a lot number; orders are picked first-expiry-first-out.")}</span></span>
      </label>
      <FormButtons onCancel={() => onDone(null)} saveLabel={t("Save product")} cancelLabel={t("Cancel")} />
    </form>
  )
}

// Warehouse + location pickers for stock forms.
function LocationPicker({ value, onChange, exclude, error, defaultWarehouse }) {
  const { t } = useT()
  const { warehouses, locations } = useData()
  const tracked = warehouses.filter((w) => locations.some((l) => l.warehouseId === w.id))
  const current = locations.find((l) => l.id === value)
  const [wid, setWid] = useState(current?.warehouseId || defaultWarehouse || tracked[0]?.id || '')
  const options = locations.filter((l) => l.warehouseId === wid && l.id !== exclude)
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("Warehouse")}>
        <select className={input} value={wid} onChange={(e) => { setWid(e.target.value); onChange('') }}>
          {!tracked.length && <option value="">{t("No storage locations yet")}</option>}
          {tracked.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </Field>
      <Field label={t("Location")} error={error}>
        <select className={input} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("Choose…")}</option>
          {options.map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}
        </select>
      </Field>
    </div>
  )
}

function FillHint({ locId, extraPallets }) {
  const { t } = useT()
  const data = useData()
  const loc = data.locations.find((l) => l.id === locId)
  if (!loc) return null
  const after = locationPallets(data, locId) + extraPallets
  const over = after > loc.capacityPallets
  return (
    <p className={`text-xs ${over ? 'text-amber-700' : 'text-slate-500'}`}>
      {t('Location after this change: {used} / {cap} pallets', { used: after, cap: loc.capacityPallets })}{over && ` · ${t('over capacity')}`}
    </p>
  )
}

// mode 'add': choose product and location, quantity is added. mode 'set': fixed row, quantity replaces (0 removes).
export function StockForm({ mode, productId: fixedProduct, locationId: fixedLoc, lot: fixedLot, onDone }) {
  const { t } = useT()
  const data = useData()
  const { products, stock, setStock } = data
  const [productId, setProductId] = useState(fixedProduct || products[0]?.id || '')
  const [loc, setLoc] = useState(fixedLoc || '')
  const [lot, setLot] = useState(fixedLot || '')
  const [expiresOn, setExpiresOn] = useState('')
  const lotKey = lot.trim() || null
  const current = stock.find((s) => s.id === stockId(productId, loc, lotKey))?.quantity || 0
  const [qty, setQty] = useState(mode === 'set' ? current : '')
  const [err, setErr] = useState({})
  const product = products.find((p) => p.id === productId)
  const result = mode === 'set' ? num(qty) : current + (num(qty) || 0)
  const extra = loc && product && Number.isFinite(result) ? palletsOf(Math.max(0, result), product) - palletsOf(current, product) : 0

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!productId) x.productId = t('Choose a product')
    if (!loc) x.loc = t('Choose a location')
    if (!isInt(qty, mode === 'set' ? 0 : 1)) x.qty = mode === 'set' ? t('Whole number, 0 or more') : t('Whole number, 1 or more')
    if (mode === 'add' && product?.trackLots && !lotKey) x.lot = t('Enter the lot number')
    setErr(x)
    if (Object.keys(x).length) return
    if (await setStock(productId, loc, result, lotKey, expiresOn || null)) onDone(true)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("Product")} error={err.productId}>
        <select className={input} value={productId} onChange={(e) => setProductId(e.target.value)} disabled={!!fixedProduct}>
          {!products.length && <option value="">{t("Add a product first")}</option>}
          {products.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
        </select>
      </Field>
      {fixedLoc
        ? <div className="text-sm text-slate-600">{t("Location")}: <span className="font-medium text-ink">{data.locations.find((l) => l.id === fixedLoc)?.code}</span></div>
        : <LocationPicker value={loc} onChange={setLoc} error={err.loc} />}
      {fixedLot && <div className="text-sm text-slate-600">{t("Lot")}: <bdi className="font-medium text-ink">{fixedLot}</bdi></div>}
      {mode === 'add' && product?.trackLots && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Lot")} error={err.lot}><input className={input} value={lot} onChange={(e) => setLot(e.target.value)} dir="ltr" /></Field>
          <Field label={t("Expiry date")}><input type="date" className={input} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} /></Field>
        </div>
      )}
      <Field label={mode === 'set' ? t("Quantity") : t("Quantity to add")} error={err.qty}>
        <input type="number" min="0" className={input} value={qty} onChange={(e) => setQty(e.target.value)} autoFocus={mode === 'set' || !!fixedProduct} />
      </Field>
      {mode === 'add' && loc && current > 0 && <p className="text-xs text-slate-500">{t('Already at this location: {n}', { n: current.toLocaleString() })}</p>}
      {mode === 'set' && num(qty) === 0 && <p className="text-xs text-amber-700">{t("0 removes this product from the location.")}</p>}
      <FillHint locId={loc} extraPallets={extra} />
      <FormButtons onCancel={() => onDone(false)} saveLabel={t("Save stock")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export function MoveForm({ productId, fromLoc, lot = null, onDone }) {
  const { t } = useT()
  const { products, stock, locations, moveStock } = useData()
  const have = stock.find((s) => s.id === stockId(productId, fromLoc, lot))?.quantity || 0
  const product = products.find((p) => p.id === productId)
  const [to, setTo] = useState('')
  const [qty, setQty] = useState(have)
  const [err, setErr] = useState({})

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!to) x.to = t('Choose a location')
    if (!isInt(qty, 1) || num(qty) > have) x.qty = t('Between 1 and {n}', { n: have })
    setErr(x)
    if (Object.keys(x).length) return
    if (await moveStock(productId, fromLoc, to, num(qty), lot)) onDone(true)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="text-sm text-slate-600">
        <span className="font-medium text-ink">{product?.sku}</span> · {product?.name}
        <div>{t('From {code} ({n} in stock)', { code: locations.find((l) => l.id === fromLoc)?.code, n: have.toLocaleString() })}{lot && <> · {t("Lot")} <bdi>{lot}</bdi></>}</div>
      </div>
      <LocationPicker value={to} onChange={setTo} exclude={fromLoc} error={err.to} defaultWarehouse={locations.find((l) => l.id === fromLoc)?.warehouseId} />
      <Field label={t("Quantity to move")} error={err.qty}><input type="number" min="1" max={have} className={input} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
      <FillHint locId={to} extraPallets={product && isInt(qty, 1) ? palletsOf(num(qty), product) : 0} />
      <FormButtons onCancel={() => onDone(false)} saveLabel={t("Move stock")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export function LocationsForm({ warehouseId: initialWarehouse, onDone }) {
  const { t } = useT()
  const { warehouses, locations, addLocations } = useData()
  const [f, setF] = useState({ warehouseId: initialWarehouse || warehouses[0]?.id || '', zone: 'A', count: 10, start: 1, capacity: 1 })
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const valid = /^[A-Za-z0-9]{1,3}$/.test(f.zone.trim()) && isInt(f.count, 1) && num(f.count) <= 100 && isInt(f.start, 0)
  const codes = valid ? bayCodes(f.zone, num(f.count), num(f.start)) : []
  const existing = codes.filter((c) => locations.some((l) => l.id === locationId(f.warehouseId, c))).length

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!f.warehouseId) x.warehouseId = t('Add a warehouse first')
    if (!/^[A-Za-z0-9]{1,3}$/.test(f.zone.trim())) x.zone = t('1 to 3 letters or digits')
    if (!isInt(f.count, 1) || num(f.count) > 100) x.count = t('Between 1 and {n}', { n: 100 })
    if (!isInt(f.start, 0)) x.start = t('Whole number, 0 or more')
    if (!isInt(f.capacity, 1)) x.capacity = t('Whole number, 1 or more')
    if (valid && existing === codes.length) x.count = t('All these locations already exist')
    setErr(x)
    if (Object.keys(x).length) return
    const n = await addLocations(f.warehouseId, codes, num(f.capacity))
    if (n != null) onDone(f.warehouseId)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("Warehouse")} error={err.warehouseId}>
        <select className={input} value={f.warehouseId} onChange={set('warehouseId')}>
          {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label={t("Zone")} error={err.zone}><input className={input} value={f.zone} onChange={set('zone')} dir="ltr" autoFocus /></Field>
        <Field label={t("Number of bays")} error={err.count}><input type="number" min="1" max="100" className={input} value={f.count} onChange={set('count')} /></Field>
        <Field label={t("Start at")} error={err.start}><input type="number" min="0" className={input} value={f.start} onChange={set('start')} /></Field>
        <Field label={t("Pallets per bay")} error={err.capacity}><input type="number" min="1" className={input} value={f.capacity} onChange={set('capacity')} /></Field>
      </div>
      {codes.length > 0 && (
        <p className="text-xs text-slate-500">
          <bdi dir="ltr">{codes.length > 1 ? `${codes[0]} … ${codes[codes.length - 1]}` : codes[0]}</bdi>
          {' · '}{t('{n} new locations', { n: codes.length - existing })}
          {existing > 0 && ` · ${t('{n} already exist and are skipped', { n: existing })}`}
        </p>
      )}
      <FormButtons onCancel={() => onDone(null)} saveLabel={t("Add locations")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export function LocationEditForm({ location, onDone }) {
  const { t } = useT()
  const { updateLocation } = useData()
  const [cap, setCap] = useState(location.capacityPallets)
  const [err, setErr] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    if (!isInt(cap, 1)) return setErr(t('Whole number, 1 or more'))
    if (await updateLocation(location.id, num(cap))) onDone(true)
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("Capacity (pallets)")} error={err}><input type="number" min="1" className={input} value={cap} onChange={(e) => setCap(e.target.value)} autoFocus /></Field>
      <FormButtons onCancel={() => onDone(false)} saveLabel={t("Save")} cancelLabel={t("Cancel")} />
    </form>
  )
}
