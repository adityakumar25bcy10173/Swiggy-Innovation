# Swiggy Tiffin — From Home to Desk

A responsive React + Vite hackathon prototype with an Express API and PostgreSQL persistence. The delivery journey is simulated; no Swiggy services or real delivery partners are connected.

## Run locally

1. Install Node.js 20+ and PostgreSQL 14+.
2. Create a database named `swiggy_tiffin`.
3. Copy `.env.example` to `.env`, then set `DATABASE_URL` to your local PostgreSQL connection string.
4. Apply the schema: `psql "$env:DATABASE_URL" -f server/schema.sql` (PowerShell; or run `psql -d swiggy_tiffin -f server/schema.sql`).
5. Install packages: `npm install`.
6. Start the API in one terminal: `npm run server`.
7. Start Vite in another: `npm run dev` and open the local URL it prints.

Without `DATABASE_URL`, the API runs in demo mode and the frontend keeps a booking in localStorage. The theme preference and active demo order persist across refreshes.

## API

- `GET /api/health` — database/demo status
- `POST /api/bookings` — validate and create a booking
- `GET /api/bookings/:code` — load a persisted booking
- `PATCH /api/bookings/:code/status` — advance simulated order status

Fare is an illustrative estimate: ₹35 base + ₹8 per simulated kilometre + ₹10 per additional tiffin. Sample subscription plans are also demonstrative, not actual Swiggy offers.
