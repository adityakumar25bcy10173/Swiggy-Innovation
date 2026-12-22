# Swiggy Tiffin — From Home to Desk (v2.0)

A full-stack hackathon prototype for scheduled, home-cooked meal delivery (home kitchen → college, hostel, or workplace). Built with React + TypeScript + Vite + Leaflet on the frontend and Express + PostgreSQL (with full in-memory demo fallback) on the backend.

> Independent concept prototype. Not an officially launched Swiggy service.

## Key Features Added in v2.0

### Real Interactive Map & Routing (Zero API Key)
- **Leaflet + CARTO Voyager / Dark Matter** tiles (switches seamlessly with light/dark mode, with OpenStreetMap fallback).
- **OSRM real road routing** via backend proxy (`/api/route`) with **1-hour TTL cache** and **circuit breaker** falling back to Haversine urban-road estimation if upstream is slow/offline.
- **Photon geocoding autocomplete** (`/api/geocode`) biased to Bengaluru + curated Bengaluru campus & home hubs fallback.
- **Interactive booking map**: search addresses, drag **Home (`H`)** / **Campus (`C`)** pins, or click-to-place pins directly on the map.
- **Live tracking map**: split travelled (orange) vs remaining (dashed) road polyline, smooth `requestAnimationFrame` animated scooter marker, `Auto-drive route` simulation, `Fit route` / `Follow` controls, and 250 m geofence rings.

### System Design Concepts
- **Strict Finite State Machine (FSM)** (`0→1→2→3→4→5`, cancel `0..2→6`) with RBAC transition matrix and optimistic concurrency (`version`).
- **Append-only `delivery_events`** audit trail for every transition.
- **Real-time Server-Sent Events (SSE)** (`/api/bookings/:token/stream`) backed by a Redis-ready Pub/Sub hub interface.
- **Dabbawala Geohash Batching** (`route_batches` clustering same-slot orders by geohash prefix 5 pickup/drop corridor with automatic batch discount).
- **Idempotency Keys** (`Idempotency-Key` header, 24 h cache, payload-hash conflict check `422`).
- **Slot Capacity Inventory** (`slot_capacity` per `(date, slot, zone_key)` with atomic reservation and release on cancel).
- **Transactional Outbox + Async Worker** (`outbox_events` polled every 2 s, ready for BullMQ/Redis).
- **Thermal / Freshness SLA Tracker** (60-min countdown starting at `Tiffin collected`).
- **Observability & Live Ops Console** (request IDs, structured JSON logs, cache hit rate, circuit breaker states, batch table, fleet lookup, PII-free security audit logs).

### Security Controls (Non-QR)
- **Dual OTP Handoff** (6-digit Pickup OTP + 6-digit Drop OTP) hashed with per-record salted `scrypt`, constant-time `timingSafeEqual`, 24 h expiry, and 5-attempt lockout (`423 Locked`).
- **Scoped Capability Tokens & RBAC** (128-bit `sender`, `recipient`, and `partner` tokens stored SHA-256-hashed — raw `TIF-XXXXXX` order codes cannot enumerate bookings/PII).
- **250 m Geofencing** on pickup (`2→3`) and delivery (`4→5`) completions.
- **Tamper-Evident Seal Code** logged by partner at pickup and confirmed intact/tampered by recipient.
- **Phone Number Masking** (`+91 ••••••1234`) across all tracking responses and PII-free `localStorage` (stores tokens only).
- **Strict `zod` Validation** & **Server-Side Fare Engine** (client `price` / `distanceKm` ignored).
- **Express Hardening**: `helmet` CSP headers, CORS allowlist, scoped `express-rate-limit` limiters, `16kb` body limit, sanitized error handler, SOS trigger, and `security_audit_logs`.

## Run Locally

1. Install Node.js 20+ (PostgreSQL 14+ optional — runs in full in-memory demo mode without `DATABASE_URL`).
2. Copy `.env.example` to `.env` if you want to configure `DATABASE_URL`, `ALLOWED_ORIGINS`, `SLOT_MAX_CAPACITY`, `GEOFENCE_RADIUS_METERS`, or `OPS_DEMO_KEY`.
3. Install dependencies: `npm install`.
4. Start the API: `npm run server`.
5. Start Vite dev server (in a second terminal): `npm run dev` and open the printed URL.

> Note: When `DATABASE_URL` is set, `server/index.js` automatically applies `server/schema.sql` (including safe `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` migrations for existing v1 databases) and seeds demo delivery partners.

## API Endpoints

- `GET /api/health` — DB mode, routing cache/circuit breaker health, SSE count
- `GET /api/meta` — lunch slots, stages, pricing config, curated Bengaluru hubs
- `GET /api/geocode?q=...` — cached geocoding proxy (Photon + preset fallback)
- `POST /api/route` — cached OSRM road route + server-side fare quote
- `GET /api/slots?date=YYYY-MM-DD&lat=...&lng=...` — live slot capacity per geohash zone
- `POST /api/bookings` — idempotent booking creation (dual OTP, capability tokens, batching)
- `GET /api/bookings/:token` — role-scoped tracking DTO (masked phones, no OTP hashes)
- `GET /api/bookings/:token/stream` — live SSE tracking stream
- `POST /api/bookings/:token/otp/verify` — partner-only OTP verification with lockout
- `PATCH /api/bookings/:token/status` — FSM + RBAC + geofence + OTP + seal transitions
- `POST /api/bookings/:token/location` — partner GPS update broadcast via SSE
- `POST /api/bookings/:token/seal/confirm` — recipient tamper-evident seal confirmation
- `POST /api/bookings/:token/sos` — emergency SOS alert & critical audit log
- `GET /api/ops/overview` — PII-free telemetry (protected by `X-Ops-Key` if `OPS_DEMO_KEY` is set)
