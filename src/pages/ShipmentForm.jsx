import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { CITIES, CUSTOMERS, CARRIERS, MODES, STATUSES, TODAY } from '../data/mock.js'
import { useData } from '../data/store.jsx'

const input = 'w-full rounded-md border bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
const toDateInput = (iso) => iso.slice(0, 10)

function Field({ label, error, children, hint }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <div className="mt-1">{children}</div>
      {error ? <span className="mt-1 block text-xs text-rose-600">{error}</span> : hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export default function ShipmentForm() {
  const { id } = useParams()
  const { getShipment, saveShipment } = useData()
  const navigate = useNavigate()
  const existing = id ? getShipment(id) : null

  const [f, setF] = useState(() =>
    existing
      ? { ...existing, eta: toDateInput(existing.eta) }
      : {
          customer: '', origin: 'Riyadh', destination: 'Jeddah', mode: 'Road', carrier: 'Own fleet',
          status: 'Pending', pieces: 1, weightKg: '', valueUsd: '',
          eta: toDateInput(new Date(TODAY.getTime() + 3 * 86400000).toISOString()),
        },
  )
  const [errors, setErrors] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  if (id && !existing) {
    return <p className="py-16 text-center text-slate-600">Shipment {id} was not found.</p>
  }

  const validate = () => {
    const e = {}
    if (!f.customer.trim()) e.customer = 'Customer is required'
    if (f.origin === f.destination) e.destination = 'Destination must differ from origin'
    if (!(Number(f.pieces) >= 1)) e.pieces = 'At least 1 piece'
    if (!(Number(f.weightKg) > 0)) e.weightKg = 'Enter a weight above 0'
    if (f.valueUsd !== '' && Number(f.valueUsd) < 0) e.valueUsd = 'Value cannot be negative'
    if (!f.eta) e.eta = 'ETA is required'
    else if (new Date(f.eta) < new Date(toDateInput(existing?.createdAt || TODAY.toISOString()))) e.eta = 'ETA cannot be before the creation date'
    return e
  }

  const submit = (ev) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    const savedId = saveShipment({
      ...f,
      customer: f.customer.trim(),
      pieces: Number(f.pieces),
      weightKg: Number(f.weightKg),
      valueUsd: Number(f.valueUsd || 0),
      eta: new Date(`${f.eta}T12:00:00`).toISOString(),
      vehicleId: f.mode === 'Road' ? f.vehicleId : null,
    })
    navigate(`/shipments/${savedId}`)
  }

  const cls = (k) => `${input} ${errors[k] ? 'border-rose-400' : 'border-slate-200'}`

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to={existing ? `/shipments/${existing.id}` : '/shipments'} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft size={16} /> {existing ? existing.id : 'Shipments'}
      </Link>
      <h1 className="text-xl font-semibold text-ink">{existing ? `Edit ${existing.id}` : 'New shipment'}</h1>

      <form onSubmit={submit} noValidate className="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Customer" error={errors.customer} hint="Pick an existing customer or type a new name">
              <input list="customers" className={cls('customer')} value={f.customer} onChange={set('customer')} />
              <datalist id="customers">{CUSTOMERS.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
          </div>
          <Field label="Origin">
            <select className={cls('origin')} value={f.origin} onChange={set('origin')}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Destination" error={errors.destination}>
            <select className={cls('destination')} value={f.destination} onChange={set('destination')}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Mode">
            <select className={cls('mode')} value={f.mode} onChange={set('mode')}>{MODES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Carrier">
            <select className={cls('carrier')} value={f.carrier} onChange={set('carrier')}>{CARRIERS.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
        </div>

        <div className="grid gap-5 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <Field label="Pieces" error={errors.pieces}>
            <input type="number" min="1" className={cls('pieces')} value={f.pieces} onChange={set('pieces')} />
          </Field>
          <Field label="Weight (kg)" error={errors.weightKg}>
            <input type="number" min="0" step="0.1" className={cls('weightKg')} value={f.weightKg} onChange={set('weightKg')} />
          </Field>
          <Field label="Declared value (USD)" error={errors.valueUsd}>
            <input type="number" min="0" className={cls('valueUsd')} value={f.valueUsd} onChange={set('valueUsd')} />
          </Field>
          <Field label="ETA" error={errors.eta}>
            <input type="date" className={cls('eta')} value={f.eta} onChange={set('eta')} />
          </Field>
          <Field label="Status">
            <select className={cls('status')} value={f.status} onChange={set('status')}>{STATUSES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-6">
          <Link to={existing ? `/shipments/${existing.id}` : '/shipments'} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</Link>
          <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            {existing ? 'Save changes' : 'Create shipment'}
          </button>
        </div>
      </form>
    </div>
  )
}
