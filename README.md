# SNIP — URL Shortener & Link Telemetry Console

A production-grade, single-deployable full-stack MERN URL shortener built with **Bun**, **Express.js**, **MongoDB (Mongoose)**, and **React (Vite + Tailwind CSS v4)** featuring a Daylight Swiss-Editorial telemetry interface.

---

## Features

- **Precision Link Shortening** — Generates collision-verified 6-character alphanumeric short codes with `crypto.randomBytes` and strict `http://` / `https://` validation (including self-shortening loop protection).
- **Custom Aliases** — Optional custom slugs (`/^[a-zA-Z0-9_-]{3,32}$/`) with reserved-slug guards and debounced live availability checks (`GET /api/urls/check/:alias`).
- **Expiration Management** — Presets (`Never`, `24h`, `7d`, `30d`) or custom future datetime picker. Expired links return `410 Gone` (Swiss HTML page for browsers, JSON for API clients).
- **Real-Time Telemetry & Vault** — MongoDB aggregation stats strip, search, status filter pills (`All` / `Active` / `Expiring` / `Expired`), sort options (`Most Clicks` / `Newest` / `Expiring Soon`), inline 7-day SVG sparklines, and automatic click refresh on tab focus.
- **Inspector Drawer** — Interactive `24H / 7D / 30D` SVG click analytics bar chart with hover tooltips, recent click timestamp feed, Quick Edit form, and two-step Delete confirmation.
- **QR Studio** — Backend-generated scannable QR codes (`qrcode`) served as PNG or SVG with optional attachment downloads (`?download=1`).
- **Security & Reliability** — `helmet`, `cors`, `trust proxy`, rate limiting on `POST /api/urls` (60 req / 15 min per IP), centralized Mongoose error handling, and graceful `SIGINT`/`SIGTERM` shutdown.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime & Package Manager | Bun |
| Backend | Express.js 5, Mongoose 9, Helmet, CORS, `express-rate-limit`, `qrcode`, `dotenv` |
| Database | MongoDB / MongoDB Atlas |
| Frontend | React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`) |

---

## Project Structure

```text
URL-SHORTNER-API/
├── .env.example
├── .gitignore
├── package.json              # Root scripts for Bun monorepo & single-service build
├── server/
│   ├── server.js             # Express bootstrap, static client serving, /:shortCode redirect
│   ├── package.json
│   └── src/
│       ├── config/db.js      # Mongoose connection lifecycle
│       ├── models/Url.js     # Url schema & indexes
│       ├── controllers/urlController.js
│       ├── routes/urlRoutes.js
│       ├── middleware/
│       │   ├── errorHandler.js
│       │   └── rateLimiter.js
│       └── utils/urlHelpers.js
└── client/
    ├── index.html
    ├── vite.config.js        # Tailwind v4 plugin & /api dev proxy
    ├── package.json
    └── src/
        ├── App.jsx
        ├── index.css         # @import "tailwindcss"; + @theme design tokens
        ├── services/snipApi.js
        ├── hooks/useSnipLinks.js
        ├── utils/formatters.js
        └── components/
            ├── Header.jsx
            ├── CommandDock.jsx
            ├── LinkTicket.jsx
            ├── VaultView.jsx
            ├── InspectorDrawer.jsx
            ├── ApiDocsDrawer.jsx
            └── Toast.jsx
```

---

## Environment Setup

Copy `.env.example` to `.env` in the repository root and configure your values:

```env
PORT=3000
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.example.mongodb.net/url-shortener?retryWrites=true&w=majority
BASE_URL=http://localhost:3000
```

> `server/server.js` explicitly loads `../.env` relative to `server/`, so both `bun` and `node` locate the root `.env` reliably.

---

## Local Development (Bun)

```bash
# Install dependencies for both server and client (plus root dev tools)
bun install && bun run install:all

# Start BOTH Express backend (port 3000) and Vite React frontend (port 5173) together
bun run dev

# Or run them separately:
bun run dev:server   # Express API (watch mode, port 3000)
bun run dev:client   # Vite React dev server (proxies /api -> localhost:3000)
```

### Production Build & Single-Server Run

```bash
# Install dependencies and build client/dist
bun run build

# Start Express server (serves built React app + REST API + /:shortCode redirects)
bun run start
```

---

## REST API Endpoints

> **Private Vault Isolation:** All `/api/urls/*` and `/api/stats` endpoints are privately scoped per visitor via an automatic `HttpOnly` `snip_owner` cookie (SHA-256 hashed as `ownerId` in MongoDB). API clients such as Postman or cURL can pass an explicit `x-snip-owner` header (min 16 chars) instead of cookies. Custom alias checks (`GET /api/urls/check/:alias`) remain global, and `GET /:shortCode` redirects remain 100% public.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server uptime and MongoDB connection status (`connected` / `disconnected`). |
| `GET` | `/api/stats` | Aggregated telemetry: `totalLinks`, `totalClicks`, `activeLinks`, `expiringSoonLinks`, `expiredLinks`, `topLink`. |
| `GET` | `/api/urls/check/:alias` | Validate alias regex, reserved slugs, and uniqueness (`{ alias, available, reason? }`). |
| `POST` | `/api/urls` | Rate-limited link creation. Body: `{ originalUrl, customAlias?, expiresAt? }`. Returns `201`. |
| `GET` | `/api/urls` | List links with `?search=`, `?status=all\|active\|expiring\|expired`, `?sort=clicks\|recent\|expiring`. |
| `GET` | `/api/urls/:id` | Link details, recent `clickHistory`, and pre-bucketed `24H` / `7D` / `30D` analytics. |
| `PATCH` / `PUT` | `/api/urls/:id` | Update `originalUrl` and/or `expiresAt` (`null` clears expiry). |
| `DELETE` | `/api/urls/:id` | Permanently delete a link (`200 { deleted: true, id }`). |
| `GET` | `/api/urls/:id/qr` | Generate QR code (`?format=svg` or default `png`, optional `?download=1`). |
| `GET` | `/:shortCode` | Atomic click increment + history log + `302` redirect (`404` missing, `410` expired). |

---

## Single-Service Render Deployment

1. Push the repository to GitHub (confirm `.env` is ignored by `.gitignore`).
2. Create a new **Web Service** on Render pointing to the repo root.
3. Configure:
   - **Runtime:** Node (or Bun if using a Bun buildpack/Dockerfile; `bun run build` and `bun run start` work cleanly on Bun-enabled environments).
   - **Build Command:** `bun run build`
   - **Start Command:** `bun run start`
4. Add **Environment Variables** in the Render dashboard:
   - `MONGODB_URI` — Your MongoDB Atlas connection string
   - `BASE_URL` — Your public Render URL (e.g., `https://your-service.onrender.com`)
   - `PORT` — Render injects this automatically (defaults to `3000`)
5. Deploy! Express serves both the compiled React frontend (`client/dist`), `/api/*` routes, and `/:shortCode` redirects on a single origin with zero CORS configuration issues.
