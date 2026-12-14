import { useState } from 'react'
import { Package } from 'lucide-react'
import { useAuth } from '../data/auth.jsx'
import { useT } from '../i18n/index.jsx'
import LangToggle from '../components/LangToggle.jsx'

// Shown once to a new Supabase user who has no invitation: they create a company and become its admin.
export default function Onboarding() {
  const { t } = useT()
  const { user, createOrganization, signOut } = useAuth()
  const [org, setOrg] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

  const submit = async (e) => {
    e.preventDefault()
    if (!org.trim() || !name.trim()) return setError(t('Both fields are required'))
    setBusy(true); setError('')
    try { await createOrganization(org.trim(), name.trim()) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-full place-items-center bg-slate-50 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white"><Package size={20} /></div>
          <span className="text-lg font-semibold text-ink">{t('Shipline')}</span>
          <LangToggle className="ms-auto" />
        </div>
        <h1 className="text-xl font-semibold text-ink">{t('Set up your company')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('Signed in as {email}. You will be the admin of this workspace.', { email: user.email })}</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-slate-700">{t('Company name')}
            <input className={input} value={org} onChange={(e) => setOrg(e.target.value)} autoFocus />
          </label>
          <label className="block text-sm font-medium text-slate-700">{t('Your name')}
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="text-sm text-rose-700">{error}</p>}
          <button disabled={busy} className="w-full rounded-md bg-brand-600 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">
            {t(busy ? 'Creating…' : 'Create workspace')}
          </button>
        </form>
        <p className="mt-6 text-xs text-slate-500">
          {t('Joining an existing company? Ask its admin to invite this email, then sign in again.')}{' '}
          <button onClick={signOut} className="text-brand-700 hover:underline">{t('Sign out')}</button>
        </p>
      </div>
    </div>
  )
}
