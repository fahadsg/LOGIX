import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth, can } from './data/auth.jsx'
import Login from './pages/Login.jsx'
import Customers from './pages/Customers.jsx'
import CustomerDetail from './pages/CustomerDetail.jsx'
import Billing from './pages/Billing.jsx'
import InvoiceDetail from './pages/InvoiceDetail.jsx'
import Layout from './components/Layout.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Shipments from './pages/Shipments.jsx'
import ShipmentDetail from './pages/ShipmentDetail.jsx'
import Tracking from './pages/Tracking.jsx'
import ComingSoon from './pages/ComingSoon.jsx'
import ShipmentForm from './pages/ShipmentForm.jsx'
import Fleet from './pages/Fleet.jsx'
import Warehouses from './pages/Warehouses.jsx'
import { useT } from './i18n/index.jsx'
const LiveMap = lazy(() => import('./pages/LiveMap.jsx'))

function RequireAuth({ children }) {
  const { user, ready } = useAuth()
  const location = useLocation()
  if (!ready) return null
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return children
}

// Signed in but without the permission: back to the dashboard.
function Allow({ perm, children }) {
  const { user } = useAuth()
  return can(user, perm) ? children : <Navigate to="/" replace />
}

export default function App() {
  const { t } = useT()
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="shipments" element={<Shipments />} />
        <Route path="shipments/new" element={<ShipmentForm />} />
        <Route path="shipments/:id" element={<ShipmentDetail />} />
        <Route path="shipments/:id/edit" element={<ShipmentForm />} />
        <Route path="map" element={<Allow perm="map"><Suspense fallback={<p className="text-sm text-slate-500">{t("Loading map…")}</p>}><LiveMap /></Suspense></Allow>} />
        <Route path="tracking" element={<Tracking />} />
        <Route path="fleet" element={<Allow perm="fleet"><Fleet /></Allow>} />
        <Route path="warehouses" element={<Allow perm="warehouses"><Warehouses /></Allow>} />
        <Route path="customers" element={<Allow perm="customers"><Customers /></Allow>} />
        <Route path="customers/:id" element={<Allow perm="customers"><CustomerDetail /></Allow>} />
        <Route path="billing" element={<Allow perm="billing"><Billing /></Allow>} />
        <Route path="billing/:id" element={<Allow perm="billing"><InvoiceDetail /></Allow>} />
        <Route path="settings" element={<Allow perm="settings"><ComingSoon title={t("Settings")} phase={4} /></Allow>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
