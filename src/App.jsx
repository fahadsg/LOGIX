import ConfirmDelivery from './pages/ConfirmDelivery.jsx'
import { lazy } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './data/auth.jsx'
import { can } from './data/roles.js'
import Login from './pages/Login.jsx'
import Onboarding from './pages/Onboarding.jsx'
const Deliveries = lazy(() => import('./pages/Deliveries.jsx'))
const DeliveryRoute = lazy(() => import('./pages/DeliveryRoute.jsx'))
const Customers = lazy(() => import('./pages/Customers.jsx'))
const CustomerDetail = lazy(() => import('./pages/CustomerDetail.jsx'))
const Billing = lazy(() => import('./pages/Billing.jsx'))
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail.jsx'))
import Layout from './components/Layout.jsx'
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const Shipments = lazy(() => import('./pages/Shipments.jsx'))
const ShipmentDetail = lazy(() => import('./pages/ShipmentDetail.jsx'))
const Tracking = lazy(() => import('./pages/Tracking.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))
const ShipmentForm = lazy(() => import('./pages/ShipmentForm.jsx'))
const Fleet = lazy(() => import('./pages/Fleet.jsx'))
const Warehouses = lazy(() => import('./pages/Warehouses.jsx'))
const LiveMap = lazy(() => import('./pages/LiveMap.jsx'))
const Inventory = lazy(() => import('./pages/Inventory.jsx'))
const ProductDetail = lazy(() => import('./pages/ProductDetail.jsx'))
const Receiving = lazy(() => import('./pages/Receiving.jsx'))
const ReceiptForm = lazy(() => import('./pages/ReceiptForm.jsx'))
const ReceiptDetail = lazy(() => import('./pages/ReceiptDetail.jsx'))
const Counts = lazy(() => import('./pages/Counts.jsx'))
const CountDetail = lazy(() => import('./pages/CountDetail.jsx'))
const Reports = lazy(() => import('./pages/Reports.jsx'))
const MyStock = lazy(() => import('./pages/MyStock.jsx'))
const Orders = lazy(() => import('./pages/Orders.jsx'))
const OrderForm = lazy(() => import('./pages/OrderForm.jsx'))
const OrderDetail = lazy(() => import('./pages/OrderDetail.jsx'))

function RequireAuth({ children }) {
  const { user, ready } = useAuth()
  const location = useLocation()
  if (!ready) return null
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.needsOnboarding) return <Onboarding />
  return children
}

// Signed in but without the permission: back to the dashboard.
function Allow({ perm, children }) {
  const { user } = useAuth()
  return can(user, perm) ? children : <Navigate to="/" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="c/:token" element={<ConfirmDelivery />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="shipments" element={<Shipments />} />
        <Route path="shipments/new" element={<ShipmentForm />} />
        <Route path="shipments/:id" element={<ShipmentDetail />} />
        <Route path="shipments/:id/edit" element={<ShipmentForm />} />
        <Route path="map" element={<Allow perm="map"><LiveMap /></Allow>} />
        <Route path="tracking" element={<Tracking />} />
        <Route path="fleet" element={<Allow perm="fleet"><Fleet /></Allow>} />
        <Route path="warehouses" element={<Allow perm="warehouses"><Warehouses /></Allow>} />
        <Route path="inventory" element={<Allow perm="inventory"><Inventory /></Allow>} />
        <Route path="inventory/products/:id" element={<Allow perm="inventory"><ProductDetail /></Allow>} />
        <Route path="receiving" element={<Allow perm="inventory"><Receiving /></Allow>} />
        <Route path="receiving/new" element={<Allow perm="inventory"><ReceiptForm /></Allow>} />
        <Route path="receiving/:id" element={<Allow perm="inventory"><ReceiptDetail key="detail" /></Allow>} />
        <Route path="receiving/:id/edit" element={<Allow perm="inventory"><ReceiptForm key="edit" /></Allow>} />
        <Route path="counts" element={<Allow perm="inventory"><Counts /></Allow>} />
        <Route path="counts/:id" element={<Allow perm="inventory"><CountDetail /></Allow>} />
        <Route path="reports" element={<Allow perm="inventory"><Reports /></Allow>} />
        <Route path="stock" element={<Allow perm="stock:own"><MyStock /></Allow>} />
        <Route path="orders" element={<Allow perm="orders"><Orders /></Allow>} />
        <Route path="orders/new" element={<Allow perm="orders"><OrderForm /></Allow>} />
        <Route path="orders/:id" element={<Allow perm="orders"><OrderDetail key="detail" /></Allow>} />
        <Route path="orders/:id/edit" element={<Allow perm="orders"><OrderForm key="edit" /></Allow>} />
        <Route path="deliveries" element={<Allow perm="deliveries"><Deliveries /></Allow>} />
        <Route path="deliveries/route/:driverId" element={<Allow perm="deliveries"><DeliveryRoute /></Allow>} />
        <Route path="customers" element={<Allow perm="customers"><Customers /></Allow>} />
        <Route path="customers/:id" element={<Allow perm="customers"><CustomerDetail /></Allow>} />
        <Route path="billing" element={<Allow perm="billing"><Billing /></Allow>} />
        <Route path="billing/:id" element={<Allow perm="billing"><InvoiceDetail /></Allow>} />
        <Route path="settings" element={<Allow perm="settings"><Settings /></Allow>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
