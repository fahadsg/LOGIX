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

## Phase 4 — SaaS & polish ✅
- **Arabic / English** with full RTL: translated UI, statuses, cities, dates; mirrored layout; Arabic font
- **Multi-tenant**: every table keyed by `org_id`; RLS isolates companies; same IDs allowed in different companies
- **Self-service sign-up**: new user creates a company and becomes its admin; invited users join automatically (confirmed email only)
- **Settings**: company profile (used on invoices), team roles, invitations, activity log
- **Activity log**: database trigger records who changed what (field-level diffs); admins only
- **Notifications**: delays, overdue invoices, vehicles needing a truck or service, warehouses near capacity — per role
- **Quality**: unit tests (Vitest), browser tests (Playwright), 37 database permission tests, GitHub Actions CI
- **Performance**: route-level code splitting (main bundle 742 kB → 320 kB)

## Phase 5 — Fleet & warehouse management ✅
- Admins add, edit and delete vehicles, drivers and warehouses (validated forms; a vehicle on an open trip cannot be deleted)
- Deleting a driver unassigns their vehicle; deleting a vehicle keeps past shipments' history
- Driver and warehouse changes appear in the activity log
- Database: vehicle delete policy, audit triggers on drivers/warehouses (`supabase/migrations/002_fleet_management.sql`)

## Phase 6 — Warehouse 1: inventory ✅
- **Products** per customer: SKU, unit (piece / carton / pallet), units per pallet, weight
- **Storage locations** per warehouse (zone + bay, e.g. `A-01`), added in bulk, with pallet capacity
- **Stock levels** per product and location: add, adjust (0 removes), move between locations or warehouses
- Warehouses with locations count their pallets **from stock** automatically; others keep the typed number
- Product page: stock per warehouse and location; activity log covers products, locations and stock
- Rules in the database: no negative stock; a product, location or warehouse holding stock cannot be deleted
- Roles: admin and dispatcher run stock and products; only admins define locations; customers can read their own (UI in phase 4)
- Database: `supabase/migrations/003_inventory.sql`

## Phase 7 — Warehouse 2: receiving ✅
- **Receipts** (inbound notices): customer, warehouse, expected date, customer reference, optional inbound shipment, expected products
- **Counting**: received and damaged quantities per line; short / over against the notice; "received as expected" shortcut
- **Put-away**: location per line, with automatic suggestions (same product first, then the emptiest bay with room)
- **Completion** in one database transaction (`complete_receipt`): good units go into stock, the receipt closes, the linked shipment is marked delivered; it cannot run twice
- Late and due-today receipts appear in notifications; receipt changes in the activity log
- Saving now writes parent records before children and deletes children first
- Database: `supabase/migrations/004_receiving.sql`

## Phase 8 — Warehouse 3: dispatch ✅
- **Orders** (outbound): customer, ship-from warehouse, destination city, ship-to, required date, reference, products; available quantity shown per line
- **Pick list**: reserves stock by location, visiting as few locations as possible (one location that covers the line, else the fullest first); other pick lists' reservations are respected; lines without enough stock are shown as short; sorted by location, printable; can be released
- **Picking**: picked quantity per location, "picked as listed" shortcut, partial picks allowed
- **Shipping** in one database transaction (`ship_order`): picked units leave stock, a Pending road shipment is created from the warehouse city to the destination, the order closes; it cannot run twice or take more than is in stock
- Late and due-today orders appear in notifications; order changes in the activity log
- Database: `supabase/migrations/005_dispatch.sql`

## Phase 9 — Warehouse 4: customer portal & warehouse billing ✅
- **My stock** (customers): units and pallets per product and warehouse, what is on open orders, storage used since the last invoice
- **Dispatch requests** (customers): customers order their own goods out, and can change or cancel a request until the warehouse starts picking; staff see it in Orders and get a notification
- **Storage recording**: the pallets each customer holds are recorded every day (the day's peak), nightly through pg_cron in Supabase and whenever staff open the portal
- **Warehouse service rates**: storage per pallet per day, inbound and outbound handling per pallet (Billing → Rate card)
- **Invoices** now include storage (pallet-days since the last invoice, up to yesterday) and handling for completed receipts and shipped orders, each billed once; a "Ready to invoice" preview shows what will be billed
- Database: `supabase/migrations/006_customer_portal_billing.sql`

## Phase 10 — Warehouse 5: operations ✅
- **Lots and expiry**: products can require a lot number; receipts record lot and expiry date; stock is kept per lot
- **FEFO picking**: pick lists take the lot that expires first; expired lots are never picked
- **Cycle counts**: count a warehouse or zone, scan locations and products, review differences, then complete to correct stock
- **Barcode scanning** with the phone camera (or a USB/Bluetooth scanner) in inventory, receiving, picking and counts
- **Stock movements**: every receipt, shipment, move, adjustment and count is recorded per product, location and lot
- **Warehouse reports**: movements, slow movers, expiry and low stock, each exportable to CSV
- **Alerts**: expired lots, lots expiring within 30 days, and stock below the reorder level
- Database: `supabase/migrations/007_operations.sql`

## Phase 11 — E-invoicing (ZATCA phase 1) ✅
- **Tax invoices**: standard (B2B) when the customer has a VAT number, simplified (B2C) otherwise; Arabic title; seller and buyer VAT numbers and national address; issue and supply dates; lines with taxable amount, VAT and total incl. VAT
- **QR code** on every invoice (seller, VAT number, time, total, VAT; TLV base64 as ZATCA specifies)
- **UBL 2.1 XML** download (ZATCA profile, with UUID and invoice counter), ready for the integration phase
- **Credit notes**: an unpaid invoice is cancelled in full with a reason; its shipments and services can then be invoiced again
- **Issued invoices are final**: the database refuses changes and deletions (only payment status changes); seller and buyer details are frozen at issue
- **Invoice currency** (SAR or USD) and VAT number validation in Settings and on customers
- Database: `supabase/migrations/008_einvoicing.sql`

## Phase 12 — Last-mile delivery (Riyadh, Jeddah, Dammam) ✅
- **Districts ranked by ease of delivery** (easy / medium / hard): expected minutes per delivery from the stop time, access (gated compounds, narrow streets, parking — set by dispatchers), the district's no-answer history and the drive from the warehouse; map and table per city
- **Driver zones and day routes**: each driver gets a zone of neighbouring districts around the warehouse and as many stops as fit in the shift; the most expensive stops are dropped first and moved to drivers with time left
- **Same-day second visit**: when nobody answers, the stop returns to the driver's route after the waiting time (default 2 hours), where it costs the least; after the last visit of the day (default 2) or when it no longer fits, it moves to the next day. Districts where customers often don't answer are visited first so a second visit fits
- **Route sheet** for the driver: stops in order with times, call, delivered / no answer; delivering a shipment's stop marks the shipment delivered
- Settings: waiting time, visits per day, shift length and start; first-visit success per city and district
- Database: `supabase/migrations/009_lastmile.sql`

## Phase 13 — Customer confirmations by WhatsApp (1: links) ✅
- **WhatsApp messages** for the day's stops (best sent the evening before): the dispatcher opens each chat in one click (wa.me) with a ready Arabic message and a personal link; the driver is not involved
- **Public confirmation page** (`/c/<link>`, no sign-in): the customer confirms or corrects the address, shares their location, picks a time (morning, afternoon, evening, any) or moves the delivery to another day in the next two weeks
- **Answers feed the routes**: stops are ordered by the chosen time, confirmed stops are kept first when a day is too full, moved stops leave the day; status per stop and counts per day; the route sheet shows the time, note and location
- Links are long random codes, work for 60 days and only show what the customer needs (no phone numbers); they cannot change delivered stops
- Database: `supabase/migrations/010_delivery_confirmations.sql`

## Phase 14 — Customer confirmations by WhatsApp (2: automatic) ✅
- **Automatic evening batch**: every company can turn on sending at a set time (default 18:00 Riyadh) for the next day's stops, through the WhatsApp Business Cloud API (Meta) and an approved Arabic template; one reminder when there is no answer (default after 3 hours); nothing between 21:00 and 09:00
- **Send now** for a city's day from the portal; status per stop (sent, delivered, read, not delivered) and the customers' written replies from Meta's webhook
- Server side in Supabase Edge Functions (`supabase/functions/whatsapp-send`, `whatsapp-webhook`) run every 15 minutes by pg_cron; keys live only in the functions' secrets; webhook requests must carry Meta's signature
- Deployed by GitHub Actions; set-up guide: `docs/WHATSAPP_SETUP.md`; database: `supabase/migrations/011_whatsapp.sql`

## Not built yet (ideas for next phases)
- Email / SMS notifications (needs a server: Supabase Edge Function + an email provider)
- Real GPS positions on the live map and real road times for routes (driver app, telematics or a routing service)
- Online payment of invoices (e.g. Stripe, Moyasar, HyperPay)
- ZATCA phase 2 (integration): sign invoices with a ZATCA certificate (CSID) and clear / report them through the Fatoora API — needs a server (Supabase Edge Function) and registration with ZATCA
