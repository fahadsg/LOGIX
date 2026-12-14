# Shipline — Logistics SaaS Portal

React (Vite) web portal for managing shipments, tracking and logistics operations.
Built in phases — see [ROADMAP.md](./ROADMAP.md).

## Run locally
```bash
npm install
npm run dev
```

## Modes
- **Demo** (default): data in browser storage, sign in with a demo account (admin / dispatcher / customer).
- **Supabase**: set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `.env.example`). Setup guide: [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md).

## Deploy to Vercel
1. Push this repository to GitHub.
2. In Vercel: **Add New → Project**, import the repository.
3. Framework preset: **Vite** (build `npm run build`, output `dist`). Deploy.

`vercel.json` rewrites all routes to `index.html` so deep links like `/shipments/SHP-10240` work.
