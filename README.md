# Shipline — Logistics SaaS Portal

React (Vite) portal for logistics companies: shipments, tracking, fleet, warehouses, customers and billing,
with a customer self-service portal. Arabic and English (full RTL). Multi-tenant on Supabase.
Built in phases — see [ROADMAP.md](./ROADMAP.md).

## Run locally
```bash
npm install
npm run dev
```

## Modes
- **Demo** (default): data in browser storage; sign in with a demo account (admin / dispatcher / customer).
- **Supabase**: set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `.env.example`).
  Setup guide (Arabic): [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md).

## Tests
```bash
npm test            # unit tests (Vitest): pricing, invoices, sync to Supabase, notifications, translations
npm run e2e         # browser tests (Playwright) against the production build
npm run test:db     # schema + Row Level Security tests on PostgreSQL
```
All three run on every push and pull request (`.github/workflows/ci.yml`).

## Deploy to Vercel
1. Import the GitHub repository in Vercel (preset: **Vite**).
2. Add the two Supabase variables to use a real backend, then redeploy.

`vercel.json` rewrites all routes to `index.html` so deep links like `/shipments/SHP-10240` work.

## Project layout
| Path | What |
|---|---|
| `src/pages/` | One file per screen (lazy-loaded) |
| `src/data/store.jsx` | App state, actions, optimistic saves with rollback, activity entries |
| `src/data/backend.js` | Demo (localStorage) or Supabase: load, save changed rows only |
| `src/data/auth.jsx` | Sign-in, sign-up, onboarding, role permissions |
| `src/i18n/` | Translations (`ar.js`), language switch, RTL |
| `supabase/schema.sql` | Tables, RLS policies, activity-log trigger, sign-up functions |
| `supabase/seed.sql` | Demo workspace (generated: `npm run seed:sql`) |
