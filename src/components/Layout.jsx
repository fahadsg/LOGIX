import { Suspense, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Route, Package, MapPin, Truck, Warehouse, Boxes, PackageCheck, PackageOpen, ClipboardCheck, BarChart3, Users, Receipt, Settings, Search, Menu, X, Map, LogOut, AlertCircle,
} from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { can, ROLES } from '../data/roles.js'
import { isDemo } from '../lib/supabase.js'
import LangToggle from './LangToggle.jsx'
import NotificationBell from './NotificationBell.jsx'
import { useT } from '../i18n/index.jsx'

// perm: required permission (see auth.jsx); none = everyone signed in
const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/shipments', label: 'Shipments', icon: Package },
  { to: '/tracking', label: 'Tracking', icon: MapPin },
  { to: '/map', label: 'Live map', icon: Map, perm: 'map' },
  { to: '/deliveries', label: 'Last-mile delivery', icon: Route, perm: 'deliveries' },
  { to: '/fleet', label: 'Fleet', icon: Truck, perm: 'fleet' },
  { to: '/warehouses', label: 'Warehouses', icon: Warehouse, perm: 'warehouses' },
  { to: '/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory' },
  { to: '/receiving', label: 'Receiving', icon: PackageCheck, perm: 'inventory' },
  { to: '/counts', label: 'Stock counts', icon: ClipboardCheck, perm: 'inventory' },
  { to: '/reports', label: 'Warehouse reports', icon: BarChart3, perm: 'inventory' },
  { to: '/stock', label: 'My stock', icon: Boxes, perm: 'stock:own' },
  { to: '/orders', label: 'Orders', icon: PackageOpen, perm: 'orders', customerLabel: 'My orders' },
  { to: '/customers', label: 'Customers', icon: Users, perm: 'customers' },
  { to: '/billing', label: 'Billing', icon: Receipt, perm: 'billing', customerLabel: 'Invoices' },
  { to: '/settings', label: 'Settings', icon: Settings, perm: 'settings' },
]

function DemoFooter() {
  const { t } = useT()
  const { reset } = useData()
  const { user } = useAuth()
  if (!isDemo) return null
  return (
    <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
      {t('Demo mode · data saved in this browser')}
      {can(user, 'demo:reset') && (
        <button onClick={() => confirm(t('Reset all demo data?')) && reset()} className="mt-1 block text-brand-700 hover:underline">{t("Reset demo data")}</button>
      )}
    </div>
  )
}

function UserMenu() {
  const { t } = useT()
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const initials = user.fullName.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('')
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-md p-1 hover:bg-slate-100" aria-label={t("Account menu")} aria-expanded={open}>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-800 text-xs font-semibold text-white">{initials}</span>
        <span className="hidden text-start text-xs sm:block"><span className="block font-medium text-ink"><bdi>{user.fullName}</bdi></span><span className="text-slate-500">{t(ROLES[user.role])}</span></span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute end-0 z-20 mt-2 w-56 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
            <div className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">{user.email}</div>
            <button onClick={signOut} className="flex w-full items-center gap-2 px-3 py-2 text-start text-slate-700 hover:bg-slate-50"><LogOut size={15} /> {t("Sign out")}</button>
          </div>
        </>
      )}
    </div>
  )
}

function SaveError() {
  const { t } = useT()
  const { error, clearError } = useData()
  if (!error) return null
  return (
    <div role="alert" className="fixed bottom-4 end-4 z-50 flex max-w-sm items-start gap-2 rounded-md border border-rose-200 bg-white p-3 text-sm text-rose-700 shadow-lg">
      <AlertCircle size={18} className="mt-0.5 shrink-0" />
      <span className="flex-1">{error}</span>
      <button onClick={clearError} className="text-slate-400 hover:text-ink" aria-label={t("Dismiss")}><X size={16} /></button>
    </div>
  )
}

function Sidebar({ onNavigate }) {
  const { t } = useT()
  const { user } = useAuth()
  const { organization } = useData()
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 px-5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
          <Package size={18} />
        </div>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-tight text-ink">{t("Shipline")}</span>
          {organization.name && <span className="block truncate text-xs text-slate-500"><bdi>{organization.name}</bdi></span>}
        </span>
      </div>
      <nav className="flex-1 space-y-0.5 px-3 py-2">
        {nav.filter((n) => !n.perm || can(user, n.perm)).map(({ to, label, customerLabel, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-ink'
              }`
            }
          >
            <Icon size={18} strokeWidth={1.75} />
            {t(user.role === 'customer' && customerLabel ? customerLabel : label)}
          </NavLink>
        ))}
      </nav>
      <DemoFooter />
    </div>
  )
}

export default function Layout() {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const navigate = useNavigate()

  const submit = (e) => {
    e.preventDefault()
    if (q.trim()) navigate(`/tracking?id=${encodeURIComponent(q.trim())}`)
  }

  return (
    <div className="flex h-full">
      <aside className="hidden w-60 shrink-0 print:hidden border-e border-slate-200 bg-white lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-64 bg-white shadow-xl">
            <button className="absolute end-3 top-4 p-1 text-slate-500" onClick={() => setOpen(false)} aria-label={t("Close menu")}>
              <X size={20} />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <button className="p-1 text-slate-600 lg:hidden" onClick={() => setOpen(true)} aria-label={t("Open menu")}>
            <Menu size={22} />
          </button>
          <form onSubmit={submit} className="relative max-w-md flex-1">
            <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Track a shipment, e.g. SHP-10240")}
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-sm outline-none focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-100"
            />
          </form>
          <div className="ms-auto flex items-center gap-2">
            <LangToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<p className="text-sm text-slate-500">{t("Loading…")}</p>}>
            <Outlet />
          </Suspense>
        </main>
        <SaveError />
      </div>
    </div>
  )
}
