import { useState } from 'react'
import { useData } from '../data/store.jsx'
import { CITIES, VEHICLE_TYPES } from '../data/mock.js'
import { isTracked } from '../data/inventory.js'
import Field, { FormButtons, inputClass as input } from '../components/Field.jsx'
import { useT } from '../i18n/index.jsx'

const int = (v) => (String(v).trim() === '' ? NaN : Number(v))
const LICENSES = ['Light', 'Medium', 'Heavy']

export function VehicleForm({ initial, onDone }) {
  const { t } = useT()
  const { vehicles, drivers, saveVehicle } = useData()
  const [f, setF] = useState(() => ({
    plate: '', type: VEHICLE_TYPES[0].type, capacityKg: VEHICLE_TYPES[0].capacityKg, base: CITIES[0],
    driverId: '', odometerKm: 0, nextServiceKm: 15000, ...initial,
  }))
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const setType = (e) => {
    const vt = VEHICLE_TYPES.find((x) => x.type === e.target.value)
    setF({ ...f, type: vt.type, capacityKg: initial?.id ? f.capacityKg : vt.capacityKg })
  }

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    const plate = f.plate.trim()
    if (!plate) x.plate = t('Plate number is required')
    else if (vehicles.some((v) => v.id !== f.id && v.plate.toLowerCase() === plate.toLowerCase())) x.plate = t('Another vehicle has this plate')
    if (!(int(f.capacityKg) > 0)) x.capacityKg = t('Must be more than 0')
    if (!(int(f.odometerKm) >= 0)) x.odometerKm = t('Must be 0 or more')
    if (!(int(f.nextServiceKm) >= int(f.odometerKm))) x.nextServiceKm = t('Must be at or above the odometer')
    setErr(x)
    if (Object.keys(x).length) return
    const id = await saveVehicle({
      ...f, plate, capacityKg: Math.round(int(f.capacityKg)), odometerKm: Math.round(int(f.odometerKm)), nextServiceKm: Math.round(int(f.nextServiceKm)),
    })
    if (id) onDone(id)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Plate number")} error={err.plate}><input className={input} value={f.plate} onChange={set('plate')} autoFocus dir="ltr" /></Field>
        <Field label={t("Type")}>
          <select className={input} value={f.type} onChange={setType}>{VEHICLE_TYPES.map((v) => <option key={v.type} value={v.type}>{t(v.type)}</option>)}</select>
        </Field>
        <Field label={t("Capacity (kg)")} error={err.capacityKg}><input type="number" min="1" className={input} value={f.capacityKg} onChange={set('capacityKg')} /></Field>
        <Field label={t("Base")}>
          <select className={input} value={f.base} onChange={set('base')}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
        </Field>
        <Field label={t("Odometer (km)")} error={err.odometerKm}><input type="number" min="0" className={input} value={f.odometerKm} onChange={set('odometerKm')} /></Field>
        <Field label={t("Next service at (km)")} error={err.nextServiceKm}><input type="number" min="0" className={input} value={f.nextServiceKm} onChange={set('nextServiceKm')} /></Field>
      </div>
      <Field label={t("Driver")}>
        <select className={input} value={f.driverId || ''} onChange={set('driverId')}>
          <option value="">{t("Unassigned")}</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </Field>
      <FormButtons onCancel={() => onDone(null)} saveLabel={t("Save vehicle")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export function DriverForm({ initial, onDone }) {
  const { t } = useT()
  const { saveDriver } = useData()
  const [f, setF] = useState(() => ({ name: '', phone: '', license: 'Medium', rating: '', ...initial }))
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    if (!f.name.trim()) x.name = t('Name is required')
    const rating = f.rating === '' || f.rating == null ? null : Number(f.rating)
    if (rating != null && !(rating >= 0 && rating <= 5)) x.rating = t('Between 0 and 5')
    setErr(x)
    if (Object.keys(x).length) return
    const id = await saveDriver({ ...f, name: f.name.trim(), phone: f.phone.trim(), rating })
    if (id) onDone(id)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("Name")} error={err.name}><input className={input} value={f.name} onChange={set('name')} autoFocus /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("Phone")}><input className={input} value={f.phone} onChange={set('phone')} dir="ltr" /></Field>
        <Field label={t("License")}>
          <select className={input} value={f.license} onChange={set('license')}>{LICENSES.map((l) => <option key={l} value={l}>{t(l)}</option>)}</select>
        </Field>
        <Field label={t("Rating")} error={err.rating}><input type="number" min="0" max="5" step="0.1" className={input} value={f.rating ?? ''} onChange={set('rating')} /></Field>
      </div>
      <FormButtons onCancel={() => onDone(null)} saveLabel={t("Save driver")} cancelLabel={t("Cancel")} />
    </form>
  )
}

export function WarehouseForm({ initial, onDone }) {
  const { t } = useT()
  const data = useData()
  const { warehouses, saveWarehouse } = data
  const tracked = !!initial?.id && isTracked(data, initial.id) // pallets come from stock, not typed in
  const [f, setF] = useState(() => ({ name: '', city: CITIES[0], capacityPallets: 1000, usedPallets: 0, docks: 4, manager: '', ...initial }))
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const x = {}
    const name = f.name.trim()
    if (!name) x.name = t('Name is required')
    else if (warehouses.some((w) => w.id !== f.id && w.name.toLowerCase() === name.toLowerCase())) x.name = t('A warehouse with this name exists')
    if (!(int(f.capacityPallets) > 0)) x.capacityPallets = t('Must be more than 0')
    if (tracked) { /* counted from stock */ }
    else if (!(int(f.usedPallets) >= 0)) x.usedPallets = t('Must be 0 or more')
    else if (int(f.usedPallets) > int(f.capacityPallets)) x.usedPallets = t('Cannot exceed capacity')
    if (!(int(f.docks) >= 0)) x.docks = t('Must be 0 or more')
    setErr(x)
    if (Object.keys(x).length) return
    const id = await saveWarehouse({
      ...f, name, manager: f.manager.trim(),
      capacityPallets: Math.round(int(f.capacityPallets)), usedPallets: Math.round(int(f.usedPallets)), docks: Math.round(int(f.docks)),
    })
    if (id) onDone(id)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name")} error={err.name}><input className={input} value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label={t("City")}>
          <select className={input} value={f.city} onChange={set('city')}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
        </Field>
        <Field label={t("Capacity (pallets)")} error={err.capacityPallets}><input type="number" min="1" className={input} value={f.capacityPallets} onChange={set('capacityPallets')} /></Field>
        <Field label={t("Pallets in use")} error={err.usedPallets} hint={tracked ? t("Counted from stock") : null}>
          <input type="number" min="0" className={input} value={f.usedPallets} onChange={set('usedPallets')} disabled={tracked} />
        </Field>
        <Field label={t("Loading docks")} error={err.docks}><input type="number" min="0" className={input} value={f.docks} onChange={set('docks')} /></Field>
        <Field label={t("Manager")}><input className={input} value={f.manager} onChange={set('manager')} /></Field>
      </div>
      <FormButtons onCancel={() => onDone(null)} saveLabel={t("Save warehouse")} cancelLabel={t("Cancel")} />
    </form>
  )
}
