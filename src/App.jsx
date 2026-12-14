import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Shipments from './pages/Shipments.jsx'
import ShipmentDetail from './pages/ShipmentDetail.jsx'
import Tracking from './pages/Tracking.jsx'
import ComingSoon from './pages/ComingSoon.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="shipments" element={<Shipments />} />
        <Route path="shipments/:id" element={<ShipmentDetail />} />
        <Route path="tracking" element={<Tracking />} />
        <Route path="fleet" element={<ComingSoon title="Fleet" phase={2} />} />
        <Route path="warehouses" element={<ComingSoon title="Warehouses" phase={2} />} />
        <Route path="customers" element={<ComingSoon title="Customers" phase={3} />} />
        <Route path="billing" element={<ComingSoon title="Billing" phase={3} />} />
        <Route path="settings" element={<ComingSoon title="Settings" phase={4} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
