# Kridha

Kridha is a hyperlocal B2B + B2C wholesale self-pickup marketplace built for Indian kirana store owners, local mills, and bulk buyers. It connects nearby verified suppliers with buyers through PostGIS radius discovery, tiered bulk pricing, two-phase Razorpay payments, and 4-digit OTP store handoffs—removing delivery overhead while protecting both sides from no-shows and quality disputes.

> **Project status:** Full-stack MVP (Phases 1–17) implemented and verified locally (`tsc`, `lint`, `npm test` — 81/81 unit, integration, and security tests passing — and `npm run build`). Next milestone: Vercel serverless deployment + Grafana Cloud OTLP alerting into the external Incident Management System (IMS).

## The problem

In tier-2 and tier-3 Indian cities, kirana shopkeepers and bulk buyers still source staples (basmati rice, mustard oil, atta, pulses, spices) via fragmented phone calls, WhatsApp rate lists, and physical mandi visits. Buyers have no reliable way to compare real-time wholesale slabs across nearby suppliers, while sellers suffer from unverified bulk bookings, no-shows, and cash reconciliation errors.

Kridha solves this with a transparent self-pickup workflow: buyers discover verified suppliers within 1–50 km, lock inventory with a small 5% online booking advance (₹100–₹500 per seller), inspect the goods physically at the store during their chosen IST pickup window, settle the remaining balance via Razorpay, and complete handoff with a cryptographically generated 4-digit OTP.

## What Kridha provides

- **Hyperlocal PostGIS discovery:** GiST-indexed `ST_DWithin` radius search (1–50 km) with `pg_trgm` fuzzy bilingual search, multi-category URL filters, bulk price tiers, and live percentage deal badges.
- **Two-phase self-pickup checkout:** Multi-seller cart automatically splits into per-seller `SubOrder`s with a ₹1,000 per-seller minimum, 2% clamped platform fee (₹10–₹500, included in total), and 5% clamped advance (₹100–₹500 per seller).
- **Deadlock-free inventory reservation:** Sorted `SELECT ... FOR UPDATE` row locks prevent overselling and checkout deadlocks; unpaid `PENDING` reservations auto-release after 15 minutes via lazy expiry and scheduled cron.
- **Server-verified Razorpay settlement:** Client Checkout HMAC-SHA256 verification (`POST /api/payments/verify`) paired with atomic `WebhookLog` `P2002` idempotent webhook reconciliation and expired payment-link recovery.
- **Dual-surface authentication & KYC encryption:** 10-digit phone + 4-digit Argon2id PIN buyer/seller auth with atomic refresh-token rotation and reuse detection, completely isolated from bcrypt-12 Admin auth (`kridha_admin` + `ADMIN_JWT_SECRET`). Seller PAN, GST, and bank details are encrypted at rest using AES-256-GCM.
- **Role-based dashboards & public storefronts:** Bilingual (conversational Hindi & English) Buyer Account (`Buying`), Seller Hub (`Selling` — Products, Orders, Deals, Pickup Windows, Reviews, Payouts), Public Storefronts (`/sellers/[id]`), and Isolated Admin Panel (`/admin/sellers`, `/admin/audit`, `/admin/admins`).
- **Serverless observability:** Vercel `@vercel/otel` OTLP push via Next.js `after()`, Prometheus-compatible `/api/metrics`, trace-correlated Pino JSON logs, and a live `/health` telemetry dashboard.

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

## What makes it different

- **Inspect before full settlement:** Only a capped booking advance (₹100–₹500 per seller) is paid online; buyers retain full quality leverage at pickup.
- **Database-enforced financial invariants:** Overselling, duplicate webhook processing, double cancellations, and OTP replay are prevented at the PostgreSQL lock/constraint boundary rather than application-only checks.
- **Isolated admin governance:** Separate credentials, secret (`ADMIN_JWT_SECRET`), cookie (`kridha_admin`), RBAC (`REVIEWER` vs `SUPER_ADMIN`), and immutable `AdminAuditLog`.
- **Built for Vercel serverless:** Transaction-pooled `pg.Pool` (`max: 3` per lambda), zero long-lived background threads, lazy 15-minute reservation expiry, and non-blocking OTLP telemetry in `after()`.
- **First-class Indian localization:** IST (`Asia/Kolkata`) pickup window and refund-tier calculations, India Post PIN code auto-fill, INR formatting, and everyday bilingual Hindi/English UX.

## Core concepts and architecture

| Concept | How Kridha uses it |
|---|---|
| Full-stack modular monolith | Next.js 16 App Router hosts both SSR/RSC storefront pages and 58 typed REST route handlers organized into `route → service → repo`. |
| Two-phase order state machine | Explicit `OrderStatus` transition table (`PENDING → CONFIRMED → AWAITING_PAYMENT → READY_FOR_OTP_VERIFICATION → COMPLETED`, plus `CANCELLED` and `DISPUTED`) enforced under `FOR UPDATE`. |
| Sorted row locking | Checkout acquires `Product` row locks in deterministic ascending `id` order to eliminate AB-BA deadlocks across multi-item carts. |
| Atomic payment reconciliation | Both Checkout verification and Razorpay webhooks enforce constant-time HMAC-SHA256 checks and PostgreSQL `@unique` (`P2002`) deduplication. |
| Field-level encryption at rest | AES-256-GCM (`enc:v1:<iv>:<tag>:<ciphertext>`) encrypts seller PAN, GST, and bank account numbers before Prisma writes. |
| Fail-open caching & rate limiting | Upstash Redis caches hot geo-feeds and enforces 3-layer rate limits (per-IP, per-account login stuffing, global auth DDoS) while failing open if Redis is unreachable. |

## Technology

- **Framework & UI:** Next.js 16.1.6 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS, Radix UI, Lucide Icons, TanStack Query v5, React Hook Form, Zustand, `next-intl`
- **Database & Spatial Search:** PostgreSQL 16 + PostGIS + `pg_trgm`, Prisma 7.8 (`@prisma/adapter-pg`, `pg`)
- **Caching & Rate Limiting:** Upstash Redis (HTTP serverless) / Local Redis 7 (Docker dev), `@upstash/ratelimit`
- **Payments & Media:** Razorpay (Orders, Checkout, Payment Links, Webhooks), Cloudinary (signed direct uploads)
- **Security & Auth:** Argon2id (user PINs), bcrypt-12 (admin passwords), HS256 JWT (`jsonwebtoken`), AES-256-GCM (`node:crypto`)
- **Validation & Observability:** Zod v4, Pino JSON logger, `@vercel/otel`, OpenTelemetry OTLP/HTTP, Prometheus `/api/metrics`
- **Testing & Local Infra:** Jest (unit, Supertest integration, RBAC security suites), k6 load scripts, Docker Compose

## Run locally

### Prerequisites

- Node.js 20+ (22 LTS recommended)
- Docker and Docker Compose (for local PostgreSQL+PostGIS and Redis)

### Setup

```bash
git clone https://github.com/buildwithabhishekk/kridha.git
cd kridha
npm ci
cp .env.example .env
```

Configure required environment variables in `.env` (`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `FIELD_ENCRYPTION_KEY`, `CRON_SECRET`, Razorpay Test Mode keys, Cloudinary keys). Ensure `LOAD_TEST_MODE` is unset for real Razorpay Test Mode checkout.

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

Load testing scripts (`k6`) live in `_tests_/load/` covering latency percentiles, throughput, inventory race conditions, webhook idempotency, and concurrent checkouts.

## Future scope

- **Phase 18 — Grafana Cloud + OpenTelemetry Alerting → IMS:** Push OTLP traces and Payment/Database/Redis error/latency delta metrics from Kridha (Vercel) to Grafana Cloud Free Tier, firing PromQL alert webhooks into the external Incident Management System (IMS) AWS backend.
- **Automated Razorpay Route / Payouts:** Replace test-mode payout ledger settlement with live RazorpayX fund transfers.
- **Dispute Resolution Workflow:** Dedicated Admin dispute adjudication UI for `DISPUTED` sub-orders.
- **WhatsApp / SMS OTP Notifications:** External transactional messaging alongside in-app notifications.

## Documentation

- [Product requirements (`docs/PRD.md`)](./docs/PRD.md)
- [Architecture and ADRs (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [API reference (`docs/API.md`)](./docs/API.md)
- [Domain model (`docs/DOMAIN_MODEL.md`)](./docs/DOMAIN_MODEL.md)
- [CTO / Engineering interview bank (`docs/INTERVIEW.md`)](./docs/INTERVIEW.md)
