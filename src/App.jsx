import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Shipments from './pages/Shipments.jsx'
import ShipmentDetail from './pages/ShipmentDetail.jsx'
import Tracking from './pages/Tracking.jsx'
import ComingSoon from './pages/ComingSoon.jsx'
import ShipmentForm from './pages/ShipmentForm.jsx'
import Fleet from './pages/Fleet.jsx'
import Warehouses from './pages/Warehouses.jsx'
const LiveMap = lazy(() => import('./pages/LiveMap.jsx'))

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="shipments" element={<Shipments />} />
        <Route path="shipments/new" element={<ShipmentForm />} />
        <Route path="shipments/:id" element={<ShipmentDetail />} />
        <Route path="shipments/:id/edit" element={<ShipmentForm />} />
        <Route path="map" element={<Suspense fallback={<p className="text-sm text-slate-500">Loading map…</p>}><LiveMap /></Suspense>} />
        <Route path="tracking" element={<Tracking />} />
        <Route path="fleet" element={<Fleet />} />
        <Route path="warehouses" element={<Warehouses />} />
        <Route path="customers" element={<ComingSoon title="Customers" phase={3} />} />
        <Route path="billing" element={<ComingSoon title="Billing" phase={3} />} />
        <Route path="settings" element={<ComingSoon title="Settings" phase={4} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
