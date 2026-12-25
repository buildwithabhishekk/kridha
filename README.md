# Kridha

[![CI](https://github.com/buildwithabhishekk/kridha/actions/workflows/ci.yml/badge.svg)](https://github.com/buildwithabhishekk/kridha/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live-kridha--marketplace.vercel.app-000000?logo=vercel&logoColor=white)](https://kridha-marketplace.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)

Kridha is a hyperlocal B2B + B2C wholesale self-pickup marketplace built for Indian kirana store owners, local mills, and bulk buyers. It connects nearby verified suppliers with buyers through PostGIS radius discovery, tiered bulk pricing, two-phase Razorpay payments, and 4-digit OTP store handoffs—removing delivery overhead while protecting both sides from no-shows and quality disputes.

> **Project status:** Live in production at [kridha-marketplace.vercel.app](https://kridha-marketplace.vercel.app) (Vercel Mumbai `bom1` co-located with Supabase `ap-south-1`). Phases 1–19 complete with a green GitHub Actions CI/CD pipeline (`tsc`, `lint`, 81/81 unit/integration/security tests, PostGIS migration + build verification), production k6 load-test benchmarks and live AWS EventBridge + Lambda → Incident Management System (IMS) monitoring.

## The problem

In tier-2 and tier-3 Indian cities, kirana shopkeepers and bulk buyers still source staples (basmati rice, mustard oil, atta, pulses, spices) via fragmented phone calls, WhatsApp rate lists, and physical mandi visits. Buyers have no reliable way to compare real-time wholesale slabs across nearby suppliers, while sellers suffer from unverified bulk bookings, no-shows, and cash reconciliation errors.

Kridha solves this with a transparent self-pickup workflow: buyers discover verified suppliers within 1–50 km, lock inventory with a small 5% online booking advance (₹100–₹500 per seller), inspect the goods physically at the store during their chosen IST pickup window, settle the remaining balance via Razorpay, and complete handoff with a cryptographically generated 4-digit OTP.

## What Kridha provides

- **Hyperlocal PostGIS discovery:** GiST-indexed `ST_DWithin` radius search (1–50 km) with `pg_trgm` fuzzy bilingual search, multi-category URL filters, bulk price tiers, and live percentage deal badges.
- **Two-phase self-pickup checkout:** Multi-seller cart automatically splits into per-seller `SubOrder`s with a ₹1,000 per-seller minimum, 2% clamped platform fee (₹10–₹500, included in total), and 5% clamped advance (₹100–₹500 per seller).
- **Deadlock-free inventory reservation:** Sorted `SELECT ... FOR UPDATE` row locks prevent overselling and checkout deadlocks; unpaid `PENDING` reservations auto-release after 15 minutes via lazy expiry and a scheduled GitHub Actions cron (`*/15 * * * *`).
- **Server-verified Razorpay settlement:** Client Checkout HMAC-SHA256 verification (`POST /api/payments/verify`) paired with atomic `WebhookLog` `P2002` idempotent webhook reconciliation and expired payment-link recovery.
- **Dual-surface authentication & KYC encryption:** 10-digit phone + 4-digit Argon2id PIN buyer/seller auth with atomic refresh-token rotation and reuse detection, completely isolated from bcrypt-12 Admin auth (`kridha_admin` + `ADMIN_JWT_SECRET`). Seller PAN, GST, and bank details are encrypted at rest using AES-256-GCM.
- **Role-based dashboards & public storefronts:** Bilingual (conversational Hindi & English) Buyer Account (`Buying`), Seller Hub (`Selling` — Products, Orders, Deals, Pickup Windows, Reviews, Payouts), Public Storefronts (`/sellers/[id]`), and Isolated Admin Panel (`/admin/sellers`, `/admin/audit`, `/admin/admins`).
- **Production observability & incident readiness:** \@vercel/otel`tracing, Bearer-protected`/api/metrics`, deep health + rolling Redis telemetry (`/api/internal/health`), TTL-bounded chaos drills (`/api/internal/chaos`), and an AWS EventBridge + Lambda (`kridha-ims-monitor`) poller wired to an external IMS.`

## How it works

```text
Buyer (Web / Mobile)
    │ PostGIS radius search (1–50 km) + bulk price tiers
    ▼
Multi-seller Cart ──► POST /api/cart/checkout (sorted FOR UPDATE stock lock, 15m hold)
                            │
                            ├── Phase 1 (Online): 5% Advance via Razorpay Checkout
                            │   └── HMAC verify + P2002 idempotent webhook ──► CONFIRMED
                            │
                            └── Phase 2 (At Store during IST Pickup Window):
                                ├── Inspect goods physically
                                ├── Seller triggers Razorpay Payment Link ──► AWAITING_PAYMENT
                                ├── Remaining balance captured ──► READY_FOR_OTP_VERIFICATION (CSPRNG 4-digit OTP)
                                └── Seller verifies OTP (atomic row lock, clears OTP) ──► COMPLETED + Payout queued
```

PostgreSQL (with PostGIS) is the single source of truth. Redis (Upstash HTTP in production, local TCP in Docker dev) provides cache-aside read acceleration and 3-layer sliding-window rate limiting with fail-open degradation so a Redis outage never blocks browsing or checkout.

## Verified production load-testing benchmarks (k6)

All benchmarks ran against live production (`https://kridha-marketplace.vercel.app`) with `proxy.ts`, Upstash Redis rate limiting, and Supabase PostgreSQL active (no security layers bypassed):

| Run / Configuration                                | Load Profile                                 | Throughput   | `5xx` / `503` | `429` Rate Limit | Latency (p95)                                               | Key Finding                                                                                           |
| -------------------------------------------------- | -------------------------------------------- | ------------ | ------------- | ---------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Pre-alignment (`iad1` → `ap-south-1`)**          | 8,022 reqs, 9.5 min, peak 50 VUs (single IP) | 14.05 req/s  | `0.00%` (`0`) | `89.30%`         | `2,859 ms` (`expected_response:true`)                       | Cross-ocean RTT inflated uncached DB/health latency; 121 TCP/TLS/EOF drops (~1.5%).                   |
| **Post-alignment Phase A (`bom1` → `ap-south-1`)** | 582 reqs, 60s, 6 VUs (single IP)             | 9.49 req/s   | `0.00%` (`0`) | `65.63%`         | Products `166.09 ms`, Deals `161.26 ms`, Health `159.05 ms` | Moving Vercel functions to Mumbai (`bom1`) eliminated cross-ocean overhead.                           |
| **Post-alignment Phase B (`bom1` → `ap-south-1`)** | 28,814 reqs, 2m45s, 5 → 150 VUs (single IP)  | 173.99 req/s | `0.00%` (`0`) | `98.10%`         | Products `125.52 ms`, Deals `126.80 ms`, Health `130.72 ms` | Rate limiter shielded PostgreSQL from saturation; 440 transport/timeout drops (~1.53%) at peak burst. |

## Core concepts and architecture

| Concept                           | How Kridha uses it                                                                                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Full-stack modular monolith       | Next.js 16 App Router hosts both SSR/RSC storefront pages and 60 typed REST route handlers organized into `route → service → repo`.                                                       |
| Two-phase order state machine     | Explicit `OrderStatus` transition table (`PENDING → CONFIRMED → AWAITING_PAYMENT → READY_FOR_OTP_VERIFICATION → COMPLETED`, plus `CANCELLED` and `DISPUTED`) enforced under `FOR UPDATE`. |
| Sorted row locking                | Checkout acquires `Product` row locks in deterministic ascending `id` order to eliminate AB-BA deadlocks across multi-item carts.                                                         |
| Atomic payment reconciliation     | Both Checkout verification and Razorpay webhooks enforce constant-time HMAC-SHA256 checks and PostgreSQL `@unique` (`P2002`) deduplication.                                               |
| Field-level encryption at rest    | AES-256-GCM (`enc:v1:<iv>:<tag>:<ciphertext>`) encrypts seller PAN, GST, and bank account numbers before Prisma writes.                                                                   |
| Fail-open caching & rate limiting | Upstash Redis caches hot geo-feeds and enforces 3-layer rate limits (per-IP, per-account login stuffing, global auth DDoS) while failing open if Redis is unreachable.                    |
| Serverless observability & IMS    | \@vercel/otel`tracing + rolling Redis telemetry buckets + AWS EventBridge/Lambda polling`/api/internal/health` to open/resolve IMS incidents.                                             | `   |

## Technology

- **Framework & UI:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS, Radix UI, Lucide Icons, TanStack Query v5, React Hook Form, Zustand, `next-intl`
- **Database & Spatial Search:** PostgreSQL 16 + PostGIS + `pg_trgm`, Prisma 7.8 (`@prisma/adapter-pg`, `pg.Pool` capped at `max: 3` per Vercel lambda)
- **Caching & Rate Limiting:** Upstash Redis (HTTP serverless) / Local Redis 7 (Docker dev), `@upstash/ratelimit`
- **Payments & Media:** Razorpay (Orders, Checkout, Payment Links, Webhooks), Cloudinary (signed direct uploads)
- **Security & Auth:** Argon2id (user PINs), bcrypt-12 (admin passwords), HS256 JWT (`jsonwebtoken`), AES-256-GCM (`node:crypto`)
- **Validation & Observability:** Zod v4, Pino JSON logger, \@vercel/otel`, AWS EventBridge + Lambda (`kridha-ims-monitor`)`
- **CI/CD & Testing:** GitHub Actions (Node 22, typecheck, lint, unit tests, PostGIS migration/seed/build + 15-min `expire-orders` cron), Jest (unit, Supertest integration, RBAC security), k6 load scripts, Docker Compose

## Run locally

### Prerequisites

- **Node.js 22+** (LTS)
- Docker and Docker Compose (for local PostgreSQL+PostGIS and Redis)

### Setup

```bash
git clone [https://github.com/buildwithabhishekk/kridha.git](https://github.com/buildwithabhishekk/kridha.git)
cd kridha
npm ci
cp .env.example .env
```

Configure required environment variables in `.env`:

- **Database & Auth:** `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `FIELD_ENCRYPTION_KEY`, `CRON_SECRET`
- **Payments & Media:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, Cloudinary keys
- **Observability & Internal Monitoring (production/optional):** `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `METRICS_SECRET`, `INTERNAL_HEALTH_TOKEN`, `INTERNAL_CHAOS_TOKEN`, `CHAOS_ENABLED`
- Ensure `LOAD_TEST_MODE` is unset for real Razorpay Test Mode checkout.

Start local PostGIS PostgreSQL and Redis, apply migrations, and seed deterministic Gorakhpur data:

```bash
docker compose up -d
npx prisma migrate deploy
npx prisma db seed
```

Optional — bootstrap a Super Admin account for `/admin/login`:

```bash
npx tsx scripts/create-admin.ts
```

Start the development server:

```bash
npm run dev
```

Seeded local accounts (PIN `1234`):

- **Buyer:** `9876540099` (plus race-test buyers `9876540010`, `9876540011`)
- **Verified Sellers:** `9876540001`, `9876540002`

## Deployment & CI/CD

- **Hosting:** Deployed on Vercel Serverless in Mumbai (`bom1`) co-located with Supabase PostgreSQL/PostGIS (`ap-south-1`) and Upstash Redis.
- **CI Pipeline (`.github/workflows/ci.yml`):** Runs on every push/PR to `main`/`master` using Node 22—executes `npm ci`, `npx tsc --noEmit`, `npm run lint`, `npm run test:unit`, and an integration job against `postgis/postgis:16-3.4` (`prisma migrate deploy`, `prisma db seed`, and `npm run build`).
- **Scheduled Expiry Cron (`.github/workflows/expire-orders.yml`):** Supplements Vercel Hobby's daily cron limit by calling `GET /api/cron/expire-orders` every 15 minutes using GitHub repository secrets `APP_URL` and `CRON_SECRET`.

## Development checks

```bash
# Static checks & production build (offline)
npx tsc --noEmit
npm run lint
npm run test:unit
npm run build

# Full test suite (81 tests: 60 unit + 4 integration + 17 security)
# Requires `npm run dev` running in a second terminal with seeded Postgres
npm test
```

Load testing scripts (`k6`) live in `_tests_/load/` and `loadtest/k6/` covering latency percentiles, throughput, inventory race conditions, webhook idempotency, and production edge stress tests.

## Future scope

- **Automated Razorpay Route / Payouts:** Replace test-mode payout ledger settlement with live RazorpayX fund transfers.
- **Dispute Resolution Workflow:** Dedicated Admin dispute adjudication UI for `DISPUTED` sub-orders.
- **WhatsApp / SMS OTP Notifications:** External transactional messaging alongside in-app notifications.

## Documentation

- [Product requirements (`docs/PRD.md`)](./docs/PRD.md)
- [Architecture and ADRs (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [API reference (`docs/API.md`)](./docs/API.md)
- [Domain model (`docs/DOMAIN_MODEL.md`)](./docs/DOMAIN_MODEL.md)
- [CTO / Engineering interview bank (`docs/INTERVIEW.md`)](./docs/INTERVIEW.md)

## Connect with me

[![Portfolio](https://img.shields.io/badge/Portfolio-buildwithabhishekk.vercel.app-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://buildwithabhishekk.vercel.app/)
[![GitHub](https://img.shields.io/badge/GitHub-buildwithabhishekk-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/buildwithabhishekk)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Abhishek_Kumar-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/abhishekkumar878/)
[![Email](https://img.shields.io/badge/Email-buildwithabhishek.k%40gmail.com-EA4335?style=for-the-badge&logo=gmail&logoColor=white)](mailto:buildwithabhishek.k@gmail.com)
