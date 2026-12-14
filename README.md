# Shipline — Logistics SaaS Portal

React (Vite) web portal for managing shipments, tracking and logistics operations.
Built in phases — see [ROADMAP.md](./ROADMAP.md).

## Run locally
```bash
npm install
npm run dev
```

## Deploy to Vercel
1. Push this repository to GitHub.
2. In Vercel: **Add New → Project**, import the repository.
3. Framework preset: **Vite** (build `npm run build`, output `dist`). Deploy.

`vercel.json` rewrites all routes to `index.html` so deep links like `/shipments/SHP-10240` work.
