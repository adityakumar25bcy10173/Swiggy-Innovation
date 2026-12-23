# 🍱 Swiggy Tiffin — From Home to Desk

<p align="center">
  <strong>Fresh, home-cooked meals. Scheduled for your day.</strong><br/>
  A full-stack tiffin delivery concept connecting home kitchens with students, hostel residents, and working professionals.
</p>

<p align="center">
  <a href="https://swiggy-innovation-production.up.railway.app/#book"><img src="https://img.shields.io/badge/🚀_Live_Demo-Open_App-FF6D00?style=for-the-badge" alt="Live Demo"/></a>
  <a href="https://github.com/adityakumar25bcy10173/Swiggy-Innovation"><img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github" alt="GitHub Repository"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-18+-61DAFB?style=flat&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/TypeScript- blue?style=flat&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/Vite-Fast_Builds-646CFF?style=flat&logo=vite&logoColor=white" />
  <img src="https://img.shields.io/badge/Node.js-Backend-339933?style=flat&logo=nodedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/Express.js-API-000000?style=flat&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=flat&logo=postgresql&logoColor=white" />
  <img src="https://img.shields.io/badge/Leaflet-Maps-199900?style=flat&logo=leaflet&logoColor=white" />
</p>

> **Note:** This is an independent hackathon/concept prototype and is not an officially launched or operated Swiggy service.

---

## 🌐 Live Demo

**Try the deployed application:**  
### 👉 [https://swiggy-innovation-production.up.railway.app/#book](https://swiggy-innovation-production.up.railway.app/#book)

Open the booking experience, explore the delivery flow, and try the interactive map and tracking experience.

---

## 💡 The Idea

Finding reliable, homely food around college, hostels, and workplaces can be difficult. **Swiggy Tiffin — From Home to Desk** explores a scheduled meal-delivery model where a home kitchen can send fresh tiffins directly to a student's campus, hostel, or workplace.

The prototype focuses on more than placing an order: it models the complete delivery lifecycle, from booking and capacity allocation to partner handoff, live tracking, and delivery confirmation.

## ✨ Product Highlights

### 📅 Scheduled Tiffin Booking
- Plan deliveries around configured meal slots.
- Choose pickup and destination locations.
- View route estimates and server-calculated fare quotes.
- Check slot availability based on delivery zone and capacity.

### 🗺️ Interactive Maps & Live Delivery Tracking
- Leaflet-powered booking and tracking maps.
- Search locations with geocoding autocomplete.
- Place or adjust Home and Campus pins on the map.
- Road routes through OSRM, with cached responses and fallback distance estimation.
- Animated delivery partner marker and route-following controls.
- Visual distinction between travelled and remaining route.
- Pickup and drop geofence checks.

### 📦 Delivery Lifecycle & Operations
- Finite State Machine (FSM) for controlled booking transitions.
- Role-based access control for sender, recipient, and delivery partner.
- Append-only delivery event history.
- Server-Sent Events (SSE) for live booking updates.
- Operations overview with request telemetry, route batches, and fleet lookup.
- Thermal/freshness SLA countdown after tiffin collection.

### 🛡️ Security & Reliability
- Separate pickup and drop OTP verification.
- Salted password hashing for OTPs and constant-time comparison.
- Scoped capability tokens for booking access.
- Idempotency keys to protect booking creation from duplicate requests.
- Atomic slot-capacity reservation and release on cancellation.
- Tamper-evident seal confirmation at delivery.
- Phone number masking and minimal client-side token storage.
- Zod request validation, rate limiting, Helmet security headers, and audit logs.

### 🚚 Smart Delivery Operations
- Geohash-based batching for nearby orders in compatible time slots.
- Transactional outbox pattern with an asynchronous worker.
- Route/geocoding caching and circuit-breaker fallback.
- Request IDs and structured logs for operational debugging.

---

## 🧰 Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Maps & geospatial | Leaflet, OpenStreetMap-compatible tiles, Photon, OSRM |
| Backend | Node.js, Express |
| Database | PostgreSQL |
| Validation & security | Zod, Helmet, express-rate-limit, scrypt |
| Real-time updates | Server-Sent Events (SSE) |
| Testing | Node.js test runner |
| Deployment | Railway |

---

## 🏗️ High-Level Architecture

```text
        User / Sender                 Delivery Partner
              │                              │
              └──────── React + TypeScript ──┘
                             │
                       API Client
                             │
                       Express API
                             │
       ┌─────────────────────┼──────────────────────┐
       │                     │                      │
 Booking & FSM         Routing / Geocoding     Live Updates
       │                     │                   SSE Hub
       │                OSRM / Photon                │
       └─────────────────────┼──────────────────────┘
                             │
                    PostgreSQL / Demo Store
                             │
                  Outbox Worker & Audit Events
                             │
                       Ops Console
```

The backend supports PostgreSQL when `DATABASE_URL` is configured and includes an in-memory demo fallback for running the prototype without a database.

---

## 🚀 Run Locally

### Prerequisites
- Node.js 20 or later
- npm
- PostgreSQL 14 or later (optional for in-memory demo mode)

### 1. Clone the repository

```bash
git clone https://github.com/adityakumar25bcy10173/Swiggy-Innovation.git
cd Swiggy-Innovation
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

Copy the example environment file:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Configure the variables you need in `.env`. PostgreSQL is optional; without `DATABASE_URL`, the server uses its in-memory demo store.

### 4. Start the backend

```bash
npm run server
```

### 5. Start the frontend

Open a second terminal in the project directory:

```bash
npm run dev
```

Open the local URL printed by Vite in your browser.

---

## 🔌 API Overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Health, database mode, routing and SSE status |
| GET | `/api/meta` | Meal slots, stages, pricing and location metadata |
| GET | `/api/geocode?q=...` | Location autocomplete/geocoding |
| POST | `/api/route` | Road route and fare quote |
| GET | `/api/slots` | Slot capacity by date and delivery zone |
| POST | `/api/bookings` | Create an idempotent booking |
| GET | `/api/bookings/:token` | Fetch role-scoped booking details |
| GET | `/api/bookings/:token/stream` | Subscribe to live booking updates |
| POST | `/api/bookings/:token/otp/verify` | Verify handoff OTP |
| PATCH | `/api/bookings/:token/status` | Perform a validated delivery transition |
| POST | `/api/bookings/:token/location` | Publish delivery partner location |
| POST | `/api/bookings/:token/seal/confirm` | Confirm delivery seal condition |
| POST | `/api/bookings/:token/sos` | Trigger an SOS alert |
| GET | `/api/ops/overview` | Protected operations telemetry |

---

## 🧪 Tests

Run the API test suite with:

```bash
npm test
```

---

## 📁 Project Structure

```text
Swiggy-Innovation/
├── src/
│   ├── components/       # Booking, map, tracking, subscription, ops UI
│   ├── data/              # Location data
│   ├── lib/               # Frontend geospatial helpers
│   ├── App.tsx            # Main application
│   ├── api.ts             # API client
│   └── types.ts           # Shared frontend types
├── server/
│   ├── lib/               # Booking, routing, security, validation modules
│   ├── index.js           # Express API server
│   └── schema.sql         # PostgreSQL schema
├── tests/                 # API tests
├── .env.example           # Environment variable template
├── railway.json           # Railway deployment configuration
└── package.json
```

---

## 🔐 Demo & Safety Notes

- Use only test/demo information when exploring the prototype.
- Do not enter real personal, payment, or sensitive information.
- External map and routing services may have availability or rate limits.
- Database-backed behavior requires a configured PostgreSQL connection; otherwise demo mode is used.
- The project is a concept implementation and does not represent a production Swiggy integration.

---

## 👨‍💻 Author

**Aditya Kumar**  
GitHub: [@adityakumar25bcy10173](https://github.com/adityakumar25bcy10173)

---

<p align="center">
  <strong>From Home to Desk — bringing the comfort of home-cooked meals closer to your day. 🍱</strong>
</p>
