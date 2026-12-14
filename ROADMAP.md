# Shipline — Build Roadmap

## Phase 1 — Foundation & core shipments ✅
- Vite + React 19 + React Router + Tailwind v4
- App shell: sidebar, top bar with global tracking search, mobile menu
- Dashboard: KPIs, weekly volume chart, status breakdown, recent shipments
- Shipments list: search, status filters, pagination, CSV export
- Shipment detail with tracking timeline
- Public-style tracking page (`/tracking?id=...`)
- Deterministic mock data layer (`src/data/mock.js`)
- `vercel.json` SPA rewrites for Vercel

## Phase 2 — Operations
- Create / edit shipment form with validation
- Fleet: vehicles, drivers, availability, assignment to shipments
- Warehouses: locations, capacity, inbound / outbound
- Live map view of shipments in transit

## Phase 3 — Backend & business
- Real backend (Supabase or Node API) replacing the mock data layer
- Authentication and roles (admin, dispatcher, customer)
- Customers module and customer self-service portal
- Billing: rates, invoices, payment status

## Phase 4 — SaaS & polish
- Multi-tenant workspaces, settings, team invites
- Arabic / English with full RTL support
- Notifications (email / in-app), audit log
- Code-splitting, tests, CI on GitHub Actions
