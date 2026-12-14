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

## Phase 2 — Operations ✅
- Shared data store persisted in localStorage (`src/data/store.jsx`), with a "Reset demo data" link
- Create / edit shipment form with validation (`/shipments/new`, `/shipments/:id/edit`)
- Dispatch panel on shipment detail: change status, assign a truck (busy and in-maintenance trucks are excluded)
- Fleet: vehicles and drivers, assign drivers, maintenance toggle, service-due warnings
- Warehouses: capacity utilization, inbound / outbound shipments per site
- Live map (Leaflet + OpenStreetMap): shipments on the move and warehouses; lazy-loaded

## Phase 3 — Backend & business ✅
- Two modes: **demo** (browser storage, demo accounts) and **Supabase** (turns on when env vars are set)
- Backend adapter (`src/data/backend.js`): loads all tables, saves only changed rows, rolls back and shows an error on failure
- Supabase schema with Row Level Security (`supabase/schema.sql`) and seed data (`supabase/seed.sql`, from `npm run seed:sql`)
- Sign-in and roles: admin, dispatcher, customer; navigation and routes follow permissions
- Customer portal: customers see only their shipments and invoices, book shipments, edit while Pending
- Customers module: list, detail (shipments, invoices, balance), create / edit
- Billing: rate card, invoice generation from delivered shipments, paid / unpaid / overdue, printable invoice (Print → PDF)

## Phase 4 — SaaS & polish
- Multi-tenant workspaces, settings, team invites
- Arabic / English with full RTL support
- Notifications (email / in-app), audit log
- Code-splitting, tests, CI on GitHub Actions
