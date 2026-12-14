import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Package } from 'lucide-react'
import { useAuth } from '../data/auth.jsx'
import { DEMO_USERS, ROLES } from '../data/roles.js'
import { isDemo } from '../lib/supabase.js'
import LangToggle from '../components/LangToggle.jsx'
import { useT } from '../i18n/index.jsx'

export default function Login() {
  const { t } = useT()
  const { user, signIn, signUp } = useAuth()
  const [mode, setMode] = useState('signin')
  const [info, setInfo] = useState('')
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={location.state?.from || '/'} replace />

  const go = async (e, mail = email) => {
    e?.preventDefault()
    setBusy(true); setError('')
    try {
      if (mode === 'signup') {
        if (password.length < 8) throw new Error(t('Use at least 8 characters for the password'))
        const started = await signUp(mail, password)
        if (!started) { setInfo(t('Check your email to confirm your account, then sign in.')); setMode('signin') }
      } else await signIn(mail, password)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const input = 'mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

  return (
    <div className="grid min-h-full place-items-center bg-slate-50 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <LangToggle className="order-last ms-auto" />
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white"><Package size={20} /></div>
          <span className="text-lg font-semibold text-ink">{t("Shipline")}</span>
        </div>
        <h1 className="text-xl font-semibold text-ink">{t(mode === 'signup' ? 'Create your account' : 'Sign in')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t("Logistics portal for operations teams and customers.")}</p>

        <form onSubmit={go} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-slate-700">{t("Email")}
            <input type="email" autoComplete="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block text-sm font-medium text-slate-700">{t("Password")}
            <input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required={!isDemo} className={input} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="text-sm text-rose-700">{error}</p>}
          {info && <p className="text-sm text-emerald-700">{info}</p>}
          <button disabled={busy} className="w-full rounded-md bg-brand-600 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">
            {t(busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in')}
          </button>
        </form>
        {!isDemo && (
          <p className="mt-4 text-center text-sm text-slate-500">
            {t(mode === 'signup' ? 'Already have an account?' : 'New to Shipline?')}{' '}
            <button onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(''); setInfo('') }} className="font-medium text-brand-700 hover:underline">
              {t(mode === 'signup' ? 'Sign in' : 'Create an account')}
            </button>
          </p>
        )}

        {isDemo && (
          <div className="mt-8 rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("Demo accounts")}</div>
            <p className="mt-1 text-xs text-slate-500">{t("No backend connected. Pick a role to explore; any password works.")}</p>
            <div className="mt-3 space-y-2">
              {DEMO_USERS.map((u) => (
                <button key={u.id} onClick={() => go(null, u.email)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-start text-sm hover:border-brand-500 hover:bg-brand-50">
                  <span><span className="font-medium text-ink">{t(ROLES[u.role])}</span><span className="block text-xs text-slate-500">{u.email}</span></span>
                  <span className="text-xs text-brand-700">{t("Continue")} <span className="inline-block rtl:rotate-180">→</span></span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
