import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { CITIES, CARRIERS, MODES, STATUSES } from '../data/mock.js'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { useT } from '../i18n/index.jsx'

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
  const { t } = useT()
  const { id } = useParams()
  const { getShipment, saveShipment, customers } = useData()
  const { user } = useAuth()
  const isCustomer = user.role === 'customer'
  const navigate = useNavigate()
  const existing = id ? getShipment(id) : null

  const [f, setF] = useState(() =>
    existing
      ? { ...existing, eta: toDateInput(existing.eta) }
      : {
          customerId: isCustomer ? user.customerId : '', origin: 'Riyadh', destination: 'Jeddah', mode: 'Road', carrier: 'Own fleet',
          status: 'Pending', pieces: 1, weightKg: '', valueUsd: '',
          eta: toDateInput(new Date(Date.now() + 3 * 86400000).toISOString()),
        },
  )
  const [errors, setErrors] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  if (id && !existing) {
    return <p className="py-16 text-center text-slate-600">Shipment {id} was not found.</p>
  }
  if (existing && isCustomer && existing.status !== 'Pending') {
    return <p className="py-16 text-center text-slate-600">{existing.id} has been picked up and can no longer be changed. Contact your account manager.</p>
  }

  const validate = () => {
    const e = {}
    if (!f.customerId) e.customerId = t('Choose a customer')
    if (f.origin === f.destination) e.destination = t('Destination must differ from origin')
    if (!(Number(f.pieces) >= 1)) e.pieces = t('At least 1 piece')
    if (!(Number(f.weightKg) > 0)) e.weightKg = t('Enter a weight above 0')
    if (f.valueUsd !== '' && Number(f.valueUsd) < 0) e.valueUsd = t('Value cannot be negative')
    if (!f.eta) e.eta = t('ETA is required')
    else if (new Date(f.eta) < new Date(toDateInput(existing?.createdAt || new Date().toISOString()))) e.eta = t('ETA cannot be before the creation date')
    return e
  }

  const submit = async (ev) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    const savedId = await saveShipment({
      ...f,
      ...(isCustomer && { customerId: user.customerId, status: existing?.status || 'Pending', carrier: existing?.carrier || 'Own fleet' }),
      pieces: Number(f.pieces),
      weightKg: Number(f.weightKg),
      valueUsd: Number(f.valueUsd || 0),
      eta: new Date(`${f.eta}T12:00:00`).toISOString(),
      vehicleId: f.mode === 'Road' ? f.vehicleId : null,
    })
    if (savedId) navigate(`/shipments/${savedId}`)
  }

  const cls = (k) => `${input} ${errors[k] ? 'border-rose-400' : 'border-slate-200'}`

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to={existing ? `/shipments/${existing.id}` : '/shipments'} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft size={16} className="rtl:rotate-180" /> {existing ? existing.id : t('Shipments')}
      </Link>
      <h1 className="text-xl font-semibold text-ink">{existing ? t('Edit {name}', { name: existing.id }) : t(isCustomer ? 'Book a shipment' : 'New shipment')}</h1>
      {isCustomer && !existing && <p className="-mt-3 text-sm text-slate-500">{t("We'll confirm pickup once dispatch assigns a vehicle.")}</p>}

      <form onSubmit={submit} noValidate className="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          {!isCustomer && (
            <div className="sm:col-span-2">
              <Field label={t("Customer")} error={errors.customerId} hint={<>{t("Not listed?")} <Link to="/customers" className="text-brand-700 hover:underline">{t("Add a customer")}</Link> {t("first.")}</>}>
                <select className={cls('customerId')} value={f.customerId} onChange={set('customerId')}>
                  <option value="">{t("Select customer…")}</option>
                  {customers.map((c) => <option key={c.id} value={c.id}><bdi>{c.name}</bdi></option>)}
                </select>
              </Field>
            </div>
          )}
          <Field label={t("Origin")}>
            <select className={cls('origin')} value={f.origin} onChange={set('origin')}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
          </Field>
          <Field label={t("Destination")} error={errors.destination}>
            <select className={cls('destination')} value={f.destination} onChange={set('destination')}>{CITIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
          </Field>
          <Field label={t("Mode")}>
            <select className={cls('mode')} value={f.mode} onChange={set('mode')}>{MODES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
          </Field>
          {!isCustomer && (
            <Field label={t("Carrier")}>
              <select className={cls('carrier')} value={f.carrier} onChange={set('carrier')}>{CARRIERS.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
            </Field>
          )}
        </div>

        <div className="grid gap-5 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <Field label={t("Pieces")} error={errors.pieces}>
            <input type="number" min="1" className={cls('pieces')} value={f.pieces} onChange={set('pieces')} />
          </Field>
          <Field label={t("Weight (kg)")} error={errors.weightKg}>
            <input type="number" min="0" step="0.1" className={cls('weightKg')} value={f.weightKg} onChange={set('weightKg')} />
          </Field>
          <Field label={t("Declared value (USD)")} error={errors.valueUsd}>
            <input type="number" min="0" className={cls('valueUsd')} value={f.valueUsd} onChange={set('valueUsd')} />
          </Field>
          <Field label={t("ETA")} error={errors.eta}>
            <input type="date" className={cls('eta')} value={f.eta} onChange={set('eta')} />
          </Field>
          {!isCustomer && (
            <Field label={t("Status")}>
              <select className={cls('status')} value={f.status} onChange={set('status')}>{STATUSES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
            </Field>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-6">
          <Link to={existing ? `/shipments/${existing.id}` : '/shipments'} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Cancel")}</Link>
          <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            {t(existing ? 'Save changes' : isCustomer ? 'Book shipment' : 'Create shipment')}
          </button>
        </div>
      </form>
    </div>
  )
}
