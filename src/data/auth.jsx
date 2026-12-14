import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, isDemo } from '../lib/supabase.js'
import { translate } from '../i18n/locale.js'

export const ROLES = { admin: 'Admin', dispatcher: 'Dispatcher', customer: 'Customer' }

// Demo-mode accounts. In Supabase mode users live in auth.users + public.profiles.
export const DEMO_USERS = [
  { id: 'demo-admin', email: 'admin@logix.demo', fullName: 'Operations Admin', role: 'admin', customerId: null },
  { id: 'demo-dispatch', email: 'dispatch@logix.demo', fullName: 'Lead Dispatcher', role: 'dispatcher', customerId: null },
  { id: 'demo-customer', email: 'customer@logix.demo', fullName: 'Dr. Lina Karam (Gulf Pharma)', role: 'customer', customerId: 'CUS-003' },
]
const SESSION_KEY = 'logix:session'

// What each role may do. The UI uses this to hide things; in Supabase mode RLS enforces it on the server.
const PERMS = {
  admin: ['shipments:all', 'shipments:dispatch', 'fleet', 'warehouses', 'map', 'customers', 'customers:edit', 'billing', 'billing:manage', 'settings', 'demo:reset'],
  dispatcher: ['shipments:all', 'shipments:dispatch', 'fleet', 'warehouses', 'map', 'customers'],
  customer: ['billing'],
}
export const can = (user, perm) => !!user && PERMS[user.role]?.includes(perm)

const Ctx = createContext(null)

async function loadProfile(authUser) {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', authUser.id).single()
  if (error) throw new Error(translate('Your account has no profile yet. Ask an admin to add you in the profiles table.'))
  return { id: authUser.id, email: authUser.email, fullName: data.full_name, role: data.role, customerId: data.customer_id }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (isDemo ? DEMO_USERS.find((u) => u.id === localStorage.getItem(SESSION_KEY)) || null : null))
  const [ready, setReady] = useState(isDemo)

  useEffect(() => {
    if (isDemo) return
    const apply = async (session) => {
      try {
        setUser(session?.user ? await loadProfile(session.user) : null)
      } catch {
        setUser(null)
      }
      setReady(true)
    }
    supabase.auth.getSession().then(({ data }) => apply(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setTimeout(() => apply(session), 0) // avoid calling Supabase inside the auth callback
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const signIn = async (email, password) => {
    if (isDemo) {
      const u = DEMO_USERS.find((x) => x.email === email.trim().toLowerCase())
      if (!u) throw new Error(translate('Unknown demo account. Use one of the accounts listed below.'))
      localStorage.setItem(SESSION_KEY, u.id)
      setUser(u)
      return
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw new Error(error.message)
    setUser(await loadProfile(data.user))
  }

  const signOut = async () => {
    if (isDemo) localStorage.removeItem(SESSION_KEY)
    else await supabase.auth.signOut()
    setUser(null)
  }

  return <Ctx.Provider value={{ user, ready, signIn, signOut }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(Ctx)
