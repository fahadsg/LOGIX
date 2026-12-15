import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Trash2, Copy } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { ROLES } from '../data/roles.js'
import { useT } from '../i18n/index.jsx'
import { isDemo } from '../lib/supabase.js'
import { fmtDateTime } from '../data/mock.js'
import { CURRENCIES, validVat } from '../data/zatca.js'

const input = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

function Company() {
  const { t } = useT()
  const { organization, saveOrganization } = useData()
  const [f, setF] = useState(organization)
  const [saved, setSaved] = useState(false)
  const fields = [['name', 'Company name'], ['legalName', 'Legal name'], ['vatNumber', 'VAT number'], ['crNumber', 'CR number'], ['email', 'Billing email'], ['phone', 'Phone'],
    ['address', 'Street'], ['buildingNumber', 'Building number'], ['district', 'District'], ['city', 'City'], ['postalCode', 'Postal code'], ['country', 'Country']]
  const keys = [...fields.map(([k]) => k), 'currency']
  const dirty = keys.some((k) => (f[k] || '') !== (organization[k] || ''))
  const vatBad = !!f.vatNumber?.trim() && !validVat(f.vatNumber)

  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (f.name?.trim() && !vatBad) setSaved(await saveOrganization(Object.fromEntries(keys.map((k) => [k, (f[k] || '').trim()])))) }}
      className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-sm font-semibold text-ink">{t('Company profile')}</h2>
      <p className="mt-1 text-xs text-slate-500">{t('Shown on invoices and in the sidebar. Tax invoices (ZATCA) need the legal name, VAT number and full national address.')}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {fields.map(([k, label]) => (
          <label key={k} className={`block text-sm font-medium text-slate-700 ${k === 'address' ? 'sm:col-span-2' : ''}`}>{t(label)}
            <input className={input} value={f[k] || ''} onChange={(e) => { setSaved(false); setF({ ...f, [k]: e.target.value }) }} required={k === 'name'} />
            {k === 'vatNumber' && vatBad && <span className="mt-1 block text-xs text-rose-600">{t('A Saudi VAT number has 15 digits and starts and ends with 3')}</span>}
          </label>
        ))}
        <label className="block text-sm font-medium text-slate-700">{t('Invoice currency')}
          <select className={input} value={f.currency || 'SAR'} onChange={(e) => { setSaved(false); setF({ ...f, currency: e.target.value }) }}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{t(`currency:${c}`)}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-5 flex items-center justify-end gap-3">
        {saved && <span className="text-xs text-emerald-700">{t('Saved')}</span>}
        <button disabled={!dirty || !f.name?.trim() || vatBad} className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40">{t('Save changes')}</button>
      </div>
    </form>
  )
}

function RoleSelect({ value, onChange, disabled }) {
  const { t } = useT()
  return (
    <select value={value} onChange={onChange} disabled={disabled} aria-label={t('Role')} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm disabled:opacity-60">
      {Object.keys(ROLES).map((r) => <option key={r} value={r}>{t(ROLES[r])}</option>)}
    </select>
  )
}

function Team() {
  const { t } = useT()
  const { user } = useAuth()
  const { members, invitations, customers, setMemberRole, createInvitation, revokeInvitation } = useData()
  const [inv, setInv] = useState({ email: '', role: 'dispatcher', customerId: '' })
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const admins = members.filter((m) => m.role === 'admin').length
  const signupUrl = `${window.location.origin}/login`

  const invite = async (e) => {
    e.preventDefault()
    const email = inv.email.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr(t('Enter a valid email'))
    if (inv.role === 'customer' && !inv.customerId) return setErr(t('Choose a customer'))
    if (members.some((m) => m.email?.toLowerCase() === email) || invitations.some((i) => i.email === email)) return setErr(t('This email is already on the team or invited'))
    setErr('')
    if (await createInvitation({ ...inv, email })) setInv({ email: '', role: inv.role, customerId: '' })
  }

  return (
    <div className="space-y-5">
      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <h2 className="px-5 pt-4 text-sm font-semibold text-ink">{t('Members')}</h2>
        <table className="mt-3 w-full min-w-[640px] text-start text-sm">
          <thead className="border-y border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>{['Name', 'Email', 'Role', 'Customer account'].map((h) => <th key={h} className="px-5 py-2.5 text-start font-medium">{t(h)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((m) => {
              const self = m.id === user.id
              const lastAdmin = m.role === 'admin' && admins === 1
              return (
                <tr key={m.id}>
                  <td className="px-5 py-3 font-medium text-ink"><bdi>{m.fullName}</bdi>{self && <span className="ms-2 text-xs font-normal text-slate-500">({t('you')})</span>}</td>
                  <td className="px-5 py-3 text-slate-600">{m.email || '—'}</td>
                  <td className="px-5 py-3">
                    <RoleSelect value={m.role} disabled={self || lastAdmin}
                      onChange={(e) => e.target.value !== 'customer' ? setMemberRole(m.id, e.target.value) : customers[0] && setMemberRole(m.id, 'customer', m.customerId || customers[0].id)} />
                  </td>
                  <td className="px-5 py-3">
                    {m.role === 'customer' ? (
                      <select value={m.customerId || ''} onChange={(e) => setMemberRole(m.id, 'customer', e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
                        {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="px-5 py-3 text-xs text-slate-500">{t("You can't change your own role, and every workspace keeps at least one admin.")}</p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-ink">{t('Invite someone')}</h2>
        <p className="mt-1 text-xs text-slate-500">
          {isDemo
            ? t('In demo mode invitations are only listed here. With Supabase, the person creates an account with this email and joins automatically.')
            : t('They create an account with this email at the sign-in page and join your workspace automatically.')}
        </p>
        <form onSubmit={invite} noValidate className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block min-w-56 flex-1 text-sm font-medium text-slate-700">{t('Email')}
            <input type="email" className={input} value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} />
          </label>
          <label className="block text-sm font-medium text-slate-700">{t('Role')}
            <div className="mt-1"><RoleSelect value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })} /></div>
          </label>
          {inv.role === 'customer' && (
            <label className="block text-sm font-medium text-slate-700">{t('Customer account')}
              <select className={input} value={inv.customerId} onChange={(e) => setInv({ ...inv, customerId: e.target.value })}>
                <option value="">{t('Select customer…')}</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{t('Send invite')}</button>
        </form>
        {err && <p className="mt-2 text-sm text-rose-700">{err}</p>}

        {invitations.length > 0 && (
          <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-100">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="flex-1 text-ink">{i.email}</span>
                <span className="text-slate-500">{t(ROLES[i.role])}{i.customerId && ` · ${customers.find((c) => c.id === i.customerId)?.name || i.customerId}`}</span>
                <span className="text-xs text-slate-400">{fmtDateTime(i.createdAt)}</span>
                <button onClick={() => revokeInvitation(i.id)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={t('Revoke invitation')}><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
        {!isDemo && (
          <button onClick={() => { navigator.clipboard?.writeText(signupUrl); setCopied(true) }} className="mt-4 inline-flex items-center gap-1.5 text-xs text-brand-700 hover:underline">
            <Copy size={13} /> {t(copied ? 'Link copied' : 'Copy sign-up link')}
          </button>
        )}
      </section>
    </div>
  )
}

const ENTITY_LINK = {
  shipment: (id) => `/shipments/${id}`, customer: (id) => `/customers/${id}`, invoice: (id) => `/billing/${id}`,
  product: (id) => `/inventory/products/${id}`, receipt: (id) => `/receiving/${id}`, order: (id) => `/orders/${id}`, count: (id) => `/counts/${id}`, stock: (id) => `/inventory/products/${id.split('@')[0]}`,
}
const FIELD_LABEL = { status: 'Status', vehicleId: 'Assigned vehicle', driverId: 'Driver', paidAt: 'Paid', role: 'Role', customerId: 'Customer', weightKg: 'Weight', pieces: 'Pieces', eta: 'ETA', baseFee: 'Base fee (USD)', perKg: 'Per kg (USD)', name: 'Name', carrier: 'Carrier', mode: 'Mode', origin: 'Origin', destination: 'Destination', plate: 'Plate number', capacityKg: 'Capacity (kg)', odometerKm: 'Odometer (km)', nextServiceKm: 'Next service at (km)', phone: 'Phone', capacityPallets: 'Capacity (pallets)', usedPallets: 'Pallets in use', docks: 'Loading docks', manager: 'Manager', quantity: 'Quantity', sku: 'SKU', unit: 'Unit', unitsPerPallet: 'Units per pallet', expectedAt: 'Expected on', reference: 'Customer reference', requiredAt: 'Required by', shipTo: 'Ship to', barcode: 'Barcode', reorderLevel: 'Reorder level', trackLots: 'Track lots and expiry dates', lot: 'Lot', expiresOn: 'Expiry date', countedQty: 'Counted' }

export function Activity() {
  const { t, dir } = useT()
  const { auditLog } = useData()
  const [entity, setEntity] = useState('all')
  const list = auditLog.filter((e) => entity === 'all' || e.entity === entity)
  const val = (v) => (v === null || v === '' ? '—' : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? fmtDateTime(v) : t(String(v)))

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <h2 className="text-sm font-semibold text-ink">{t('Activity')}</h2>
        <select value={entity} onChange={(e) => setEntity(e.target.value)} className="ms-auto rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
          {['all', 'shipment', 'vehicle', 'driver', 'warehouse', 'product', 'location', 'stock', 'receipt', 'order', 'count', 'customer', 'invoice', 'rate', 'member', 'invitation', 'company'].map((k) => <option key={k} value={k}>{t(`entity:${k}`)}</option>)}
        </select>
      </div>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {list.map((e) => {
          const link = ENTITY_LINK[e.entity]?.(e.entityId)
          const changes = Object.entries(e.changes || {}).filter(([k]) => FIELD_LABEL[k] || !/At$|Id$/.test(k)).slice(0, 4)
          return (
            <li key={e.id} className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <span className="w-36 shrink-0 text-xs text-slate-500">{fmtDateTime(e.at)}</span>
              <div className="min-w-0 flex-1">
                <div className="text-ink">
                  <span className="font-medium"><bdi>{e.actorName || t('System')}</bdi></span>{' '}
                  {t(`action:${e.action}`)} {t(`entity:${e.entity}`)}{' '}
                  {link ? <Link to={link} className="font-medium text-brand-700 hover:underline">{e.entityId}</Link> : <span className="font-medium">{e.entity === 'member' || e.entity === 'invitation' ? '' : e.entityId}</span>}
                </div>
                {changes.length > 0 && (
                  <div className="mt-0.5 space-y-0.5 text-xs text-slate-500">
                    {changes.map(([k, [a, b]]) => (
                      <div key={k}>{t(FIELD_LABEL[k] || k)}: <bdi>{val(a)}</bdi> {dir === 'rtl' ? '←' : '→'} <bdi>{val(b)}</bdi></div>
                    ))}
                  </div>
                )}
              </div>
            </li>
          )
        })}
        {!list.length && <li className="px-5 py-12 text-center text-sm text-slate-500">{t('No activity yet. Changes you and your team make appear here.')}</li>}
      </ul>
    </section>
  )
}

export default function Settings() {
  const { t } = useT()
  const { reset } = useData()
  const [tab, setTab] = useState('company')
  const tabs = [['company', 'Company'], ['team', 'Team'], ['activity', 'Activity'], ...(isDemo ? [['data', 'Demo data']] : [])]
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-xl font-semibold text-ink">{t('Settings')}</h1>
      <div className="flex gap-1 border-b border-slate-200">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>{t(l)}</button>
        ))}
      </div>
      {tab === 'company' && <Company />}
      {tab === 'team' && <Team />}
      {tab === 'activity' && <Activity />}
      {tab === 'data' && (
        <section className="max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-ink">{t('Demo data')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('Everything is stored in this browser. Resetting restores the original sample shipments, fleet and invoices.')}</p>
          <button onClick={() => confirm(t('Reset all demo data?')) && reset()} className="mt-4 rounded-md border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50">{t('Reset demo data')}</button>
        </section>
      )}
    </div>
  )
}
