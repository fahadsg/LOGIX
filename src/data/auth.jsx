import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, isDemo } from '../lib/supabase.js'
import { translate } from '../i18n/locale.js'
import { seedMembers } from './seed.js'
import { LOCAL_KEY } from './backend.js'

export const ROLES = { admin: 'Admin', dispatcher: 'Dispatcher', customer: 'Customer' }

// Demo-mode accounts. In Supabase mode users live in auth.users + public.profiles.
export const DEMO_USERS = seedMembers
// Demo sign-in uses the team as saved in the browser, so role changes in Settings take effect.
const demoMembers = () => {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY))?.members || seedMembers } catch { return seedMembers }
}
const SESSION_KEY = 'logix:session'

// What each role may do. The UI uses this to hide things; in Supabase mode RLS enforces it on the server.
const PERMS = {
  admin: ['shipments:all', 'shipments:dispatch', 'fleet', 'warehouses', 'map', 'customers', 'customers:edit', 'billing', 'billing:manage', 'settings', 'demo:reset'],
  dispatcher: ['shipments:all', 'shipments:dispatch', 'fleet', 'warehouses', 'map', 'customers'],
  customer: ['billing'],
}
export const can = (user, perm) => !!user && PERMS[user.role]?.includes(perm)

const Ctx = createContext(null)

// Signed-in user without a profile: join through a pending invitation, or create a company (onboarding).
async function loadProfile(authUser) {
  let { data } = await supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle()
  if (!data) {
    const res = await supabase.rpc('accept_invitation')
    if (res.error) throw new Error(res.error.message)
    data = res.data
  }
  if (!data) return { id: authUser.id, email: authUser.email, needsOnboarding: true }
  return { id: authUser.id, email: authUser.email, fullName: data.full_name, role: data.role, customerId: data.customer_id, orgId: data.org_id }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (isDemo ? demoMembers().find((u) => u.id === localStorage.getItem(SESSION_KEY)) || null : null))
  const [ready, setReady] = useState(isDemo)

  useEffect(() => {
    if (isDemo) return
    const apply = async (session) => {
      try {
        setUser(session?.user ? await loadProfile(session.user) : null)
      } catch (e) {
        console.error(e)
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
      const u = demoMembers().find((x) => x.email === email.trim().toLowerCase())
      if (!u) throw new Error(translate('Unknown demo account. Use one of the accounts listed below.'))
      localStorage.setItem(SESSION_KEY, u.id)
      setUser(u)
      return
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw new Error(error.message)
    setUser(await loadProfile(data.user))
  }

  // Supabase only. Returns true when a session started (email confirmation off), false when an email was sent.
  const signUp = async (email, password) => {
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password })
    if (error) throw new Error(error.message)
    if (data.session) setUser(await loadProfile(data.user))
    return !!data.session
  }

  const createOrganization = async (orgName, fullName) => {
    const { error } = await supabase.rpc('create_organization', { org_name: orgName, full_name: fullName })
    if (error) throw new Error(error.message)
    const { data } = await supabase.auth.getUser()
    setUser(await loadProfile(data.user))
  }

  const signOut = async () => {
    if (isDemo) localStorage.removeItem(SESSION_KEY)
    else await supabase.auth.signOut()
    setUser(null)
  }

  return <Ctx.Provider value={{ user, ready, signIn, signUp, signOut, createOrganization }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(Ctx)
