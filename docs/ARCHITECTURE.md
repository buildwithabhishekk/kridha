# Architecture

## System Architecture

Kridha is a TypeScript full-stack modular monolith built on **Next.js 16 App Router** targeting **Vercel Serverless Functions**. UI routes and 58 REST API route handlers deploy together as one atomic unit, sharing Zod schemas, pricing math, and state-machine invariants. **PostgreSQL 16 + PostGIS** (Supabase in production) is the durable system of record. **Redis** (Upstash HTTP in production, local TCP in Docker dev) accelerates geo-catalog reads and enforces 3-layer sliding-window rate limits with fail-open degradation.

### 1. HTTP Request Flow: Proxy Gatekeeper to PostgreSQL

```mermaid
flowchart LR
  Client["Buyer / Seller / Admin Browser"] --> Proxy["Next.js 16 Proxy Gatekeeper<br/>src/proxy.ts"]
  Razorpay["Razorpay Webhooks"] --> Proxy
  Cron["Vercel Cron Scheduler"] --> Proxy

  subgraph App["Next.js 16 App Router (Vercel Serverless)"]
    Proxy -->|"Page Guard"| UI["SSR / Client Pages<br/>(main, account, protected, auth, admin)"]
    Proxy -->|"CRON_SECRET"| CronRoutes["/api/cron/*"]
    Proxy -->|"kridha_admin JWT"| AdminAPI["/api/admin/*"]
    Proxy -->|"3-Layer Rate Limit + kridha_access JWT"| UserAPI["/api/products, /cart, /orders,<br/>/payments, /sellers, /reviews"]
    Proxy -->|"Raw Body HMAC"| WebhookAPI["POST /api/webhooks/razorpay"]

    UserAPI --> Services["Service Layer<br/>src/services/*"]
    AdminAPI --> Services
    WebhookAPI --> Services
    CronRoutes --> Services
    Services --> Repos["Repository Layer<br/>src/repo/*"]
  end

  Repos --> PG[("PostgreSQL 16 + PostGIS<br/>Supabase Tx Pooler :6543")]
  Proxy -. "3-layer rate limits (fail-open)" .-> Redis[("Upstash Redis HTTP")]
  Services -. "cache-aside feeds & cart" .-> Redis
  Services --> RzpSDK["Razorpay REST API"]
  Services --> Cloud["Cloudinary Signed Uploads"]
```

### 2. Two-Phase Payment, Stock Locking & Webhook Reconciliation

```mermaid
sequenceDiagram
  participant Buyer as Buyer Browser
  participant API as Next.js API Route
  participant PG as PostgreSQL (PostGIS)
  participant Rzp as Razorpay API
  participant Seller as Seller Hub

  Buyer->>API: POST /api/cart/checkout
  API->>PG: Lazy-release expired 15m holds
  API->>PG: BEGIN TX — SELECT Product FOR UPDATE (sorted IDs)
  API->>PG: Decrement stock, create Order + SubOrders (PENDING) + History
  PG-->>API: Commit
  API->>Rzp: orders.create(totalAdvance)
  alt Razorpay fails
    API->>PG: Rollback stock & mark SubOrders CANCELLED
    API-->>Buyer: 502 RAZORPAY_ERROR (cart preserved)
  else Razorpay succeeds
    API->>PG: Store razorpayAdvanceId, clear CartItems
    API-->>Buyer: 201 { orderId, advance, razorpayOrderId }
  end

  Buyer->>Rzp: Pay 5% advance in Razorpay Checkout modal
  par Client Callback & Async Webhook
    Buyer->>API: POST /api/payments/verify (HMAC-SHA256)
    API->>PG: Atomic PENDING -> CONFIRMED + Payment(PAID)
  and
    Rzp->>API: POST /api/webhooks/razorpay (payment.captured)
    API->>PG: INSERT WebhookLog (@unique P2002 deduplication)
    API->>PG: Idempotent PENDING -> CONFIRMED
  end

  Note over Buyer,Seller: Buyer visits store during IST pickup window & inspects goods
  Seller->>API: POST /api/orders/:id/request-payment
  API->>Rzp: paymentLink.create(remainingAmount)
  API->>PG: CONFIRMED -> AWAITING_PAYMENT
  Buyer->>Rzp: Pays remaining balance via link
  Rzp->>API: Webhook (payment_link.paid)
  API->>PG: AWAITING_PAYMENT -> READY_FOR_OTP_VERIFICATION (CSPRNG 4-digit OTP)
  Seller->>API: POST /api/orders/:id/verify-otp { otp }
  API->>PG: FOR UPDATE verify OTP, clear deliveryOtp, COMPLETED + Payout(PENDING)
```

### 3. Serverless Observability & Alerting Pipeline (Live: Grafana Cloud + AWS Lambda → IMS)

```mermaid
flowchart LR
  Route["Next.js Route Handler<br/>withLogger()"] --> Pino["Pino JSON Logs<br/>traceId + spanId + requestId"]
  Route --> OTel["@vercel/otel<br/>src/instrumentation.ts"]
  Route --> Metrics["OTLP Cumulative Metrics<br/>src/lib/metrics.ts"]

  Metrics -->|"GET /api/metrics"| Prom["Prometheus Scrape"]
  Metrics -->|"Next.js after() OTLP/HTTP cumulative push"| Grafana["Grafana Cloud (Free Tier)<br/>Tempo Traces + Mimir Metrics"]
  OTel -->|"OTLP Traces"| Grafana

  EB["AWS EventBridge (Schedule)"] --> Lambda["AWS Lambda<br/>kridha-ims-monitor"]
  Lambda -->|"GET /api/internal/health<br/>Bearer INTERNAL_HEALTH_TOKEN"| Health["Kridha Deep Health +<br/>Rolling Redis Telemetry"]
  Lambda -->|"Open / Resolve Incidents"| IMS["External IMS Backend (AWS)<br/>db / redis / payment / api-gateway"]
```

### Runtime and data boundaries

| Area | Responsibility |
| --- | --- |
| **Proxy Gatekeeper (`src/proxy.ts`)** | Edge/Node request gate for page redirects, `CRON_SECRET`, isolated `/api/admin/*` verification, 3-layer rate limits, and `/api/*` JWT verification (returning 401 JSON, never 307 redirects) |
| **Auth & Session (`auth.service.ts`, `token.service.ts`)** | 10-digit phone + Argon2id PIN login, atomic refresh rotation with reuse family revocation, CSPRNG PIN reset OTPs, HttpOnly cookies (`kridha_access`, `kridha_refresh`, `kridha_has_session`) |
| **Catalog & Geo (`product.service.ts`, `product.repo.ts`)** | PostGIS `ST_DWithin` radius queries, `pg_trgm` bilingual search, multi-category filtering, bulk price tiers, active deals, cache-aside invalidation |
| **Cart & Checkout (`cart.service.ts`, `order.service.ts`)** | Step-aligned quantity validation, 30-min sliding carts, lazy 15-min hold expiry, sorted `FOR UPDATE` stock reservation, multi-seller `SubOrder` splitting, `PlatformConfig` fee/advance math |
| **Payments & Settlement (`payment.service.ts`, `razorpay.ts`)** | Checkout signature verification, P2002 webhook idempotency across 8 Razorpay event types, expired payment-link recovery, atomic OTP handoff, payout queuing |
| **Admin Governance (`admin.service.ts`, `adminJwt.ts`)** | Isolated bcrypt-12 login, brute-force lockout, `REVIEWER` vs `SUPER_ADMIN` RBAC, seller KYC/bank verification, immutable `AdminAuditLog` |
| **Shared Infrastructure (`src/lib/`)** | `db.ts` (Vercel-safe `pg.Pool`), `redis.ts` (dual Upstash/TCP), `crypto.ts` (AES-256-GCM), `time.ts` (IST helpers), `state-machine.ts`, `pricing.ts`, `refund.ts`, `metrics.ts`, `logger.ts` |

### Third-party and platform dependencies

| Dependency | Use |
| --- | --- |
| **Supabase PostgreSQL 16 + PostGIS** | Durable ACID database, spatial `ST_DWithin` queries, trigram search, row-level locks |
| **Upstash Redis (HTTP) / Redis 7 (Docker)** | Cache-aside product/cart feeds and 3-layer sliding-window rate limits (fail-open) |
| **Razorpay** | Advance orders, client Checkout modal, remaining-balance Payment Links, HMAC webhooks |
| **Cloudinary** | Signed client-direct uploads for product photos, store photos, and user avatars |
| **India Post Pincode API** | Server-proxied PIN code lookup (`GET /api/pincode`) for seller registration address auto-fill |
| **Vercel Serverless (`bom1` Mumbai) + `@vercel/otel`** | Next.js 16 hosting co-located with Supabase `ap-south-1`, cron triggers, and OTLP telemetry export |
| **AWS EventBridge + Lambda (`kridha-ims-monitor`)** | Scheduled deep-health polling of `/api/internal/health` and incident routing to external IMS |

---

## Module Responsibilities

| Module | Owns |
| --- | --- |
| **Auth / User** | Phone+PIN signup/login, refresh rotation, PIN reset, profile/avatar editing, guarded account deletion |
| **Seller** | Seller registration, KYC/bank encryption, store gallery, pickup windows, public storefront, payout ledger |
| **Product / Deal** | Seller catalog CRUD, price tiers, active percentage deals, PostGIS geo-search, trigram search |
| **Cart / Saved** | Sliding 30m cart sessions, quantity step bounds, `FAVOURITE` and `SAVED_FOR_LATER` lists |
| **Order / Payment** | Multi-seller checkout, sorted `FOR UPDATE` locks, Razorpay advance/link/webhook flows, IST refunds, OTP handoff, payouts |
| **Review / Notification** | Verified post-pickup reviews, seller rating recalculation, in-app notifications |
| **Admin** | Isolated admin auth, seller KYC approval/rejection/suspension, admin team CRUD, immutable audit log |

---

## Concerns and Decisions

| Concern | Decision |
| --- | --- |
| Scale assumption | Portfolio & load-testing marketplace targeting Vercel Free Tier + Supabase Free Tier + Upstash Free Tier ($0/mo). |
| Deployment model | Single Next.js 16 full-stack deployment on Vercel Serverless (no separate always-on backend VM required). |
| Database access | Prisma 7 with `@prisma/adapter-pg` and `pg.Pool`; parameterized `$queryRaw` for PostGIS spatial queries and `FOR UPDATE` locks. |
| Reliability | Inventory locks, payment reconciliation, and OTP verification are atomic in PostgreSQL; Redis failures fail open so core commerce continues. |
| Security boundaries | Separate JWT secrets and cookies for User vs Admin; AES-256-GCM at-rest encryption for PAN/GST/bank; server-authoritative pricing and refunds. |
| Timezone consistency | All pickup window boundaries, same-day cutoff checks, and cancellation refund tiers compute strictly in IST (`Asia/Kolkata`, UTC+5:30). |
| Observability | Trace-correlated Pino JSON logs + Prometheus `/api/metrics` + non-blocking OTLP delta push via Next.js `after()`. |

---

## Database Connection Strategy (Supabase + Vercel Serverless)

| Use Case | Connection | Why |
| --- | --- | --- |
| Production Vercel Lambdas | `DATABASE_URL` — Supabase Transaction Pooler (`port 6543`) | Each warm lambda caps `pg.Pool` at `max: 3`, `idleTimeoutMillis: 10_000`, `allowExitOnIdle: true` to stay inside Supabase free-tier connection slots. |
| Prisma Migrations & Seed | `DIRECT_URL` — Supabase Direct Connection (`port 5432`) | DDL migrations and prepared statements require session-level direct connectivity. |
| Local Development | `DIRECT_URL ?? DATABASE_URL` (Docker PostGIS `localhost:5432`) | Larger pool (`max: 15`) cached on `globalThis` across Next.js HMR reloads; TLS disabled for localhost, enforced for remote hosts. |

Local Redis skips eager TCP connection when `process.env.NEXT_PHASE === "phase-production-build"` so `next build` produces zero `ECONNREFUSED` noise when Docker Redis is stopped.

---

## Flows

- **Buyer browse & search:** Browser → `GET /api/products?lat&lng&radius&category&q` → Redis cache-aside check → PostGIS `ST_DWithin` + `pg_trgm` query → tier + deal price computation → response.
- **Silent token refresh:** Expired `kridha_access` (15m) + valid `kridha_has_session=1` (7d) → `proxy.ts` allows protected page mount → API returns `401 UNAUTHENTICATED` → Axios single-flight interceptor calls `POST /api/auth/refresh` (sends path-scoped `kridha_refresh`) → rotates tokens → replays queued requests seamlessly.
- **Checkout & payment:** `POST /api/cart/checkout` → lazy-release stale 15m holds → sorted `FOR UPDATE` stock lock → create `Order` + `SubOrder`s → call Razorpay `orders.create` (rolls back stock if Razorpay fails) → clear cart → buyer pays advance → `/api/payments/verify` + webhook reconcile to `CONFIRMED`.
- **Store pickup & settlement:** Seller triggers `POST /api/orders/:id/request-payment` → buyer pays remaining balance via Razorpay Payment Link → `payment_link.paid` webhook generates CSPRNG 4-digit OTP → buyer reads OTP at counter → seller calls `POST /api/orders/:id/verify-otp` → atomic verification clears `deliveryOtp`, sets `COMPLETED`, queues `Payout(PENDING)`.
- **Cron & lazy expiry:** Unpaid `PENDING` orders older than 15 minutes are released lazily on the next checkout touching that product AND swept by `GET /api/cron/expire-orders` (secured via constant-time `Bearer CRON_SECRET`).

---

## ADRs (Architecture Decision Records)

*(Consolidates all historical decisions from `docs/ADR.md` and `docs/DECISIONS.md` into one authoritative reference.)*

### ADR-001: Next.js 16 Full-Stack Modular Monolith on Vercel Serverless

| Status | Accepted |
| --- | --- |
| Context | Solo portfolio marketplace needing fast iteration, SSR SEO for product pages, typed APIs, and $0/month cloud hosting. |
| Decision | Build one Next.js 16 App Router codebase with `route → service → repo` layers deployed to Vercel Serverless. |
| Alternatives | Separate Express/NestJS backend + separate React SPA; microservices per domain. |
| Rationale | Eliminates CORS/cookie domain friction, shares Zod schemas and pricing helpers across server and client, and deploys atomically on Vercel Free Tier. |
| Trade-offs | No long-lived in-process background workers (handled via lazy expiry + Vercel Cron + Next.js `after()`). |
| Consequences | All route handlers must remain stateless, fast, and connection-pool-bounded. |

### ADR-002: PostgreSQL 16 + PostGIS + `pg_trgm` as Single Source of Truth

| Status | Accepted |
| --- | --- |
| Context | Kridha requires ACID financial transactions, inventory row locks, spatial radius discovery (1–50 km), and bilingual fuzzy search. |
| Decision | Use PostgreSQL 16 with PostGIS (`geography(Point, 4326)`, GiST index) and `pg_trgm` (GIN trigram indexes). |
| Alternatives | MongoDB with 2dsphere; PostgreSQL + external Elasticsearch/Algolia. |
| Rationale | Keeps geo-filtering, fuzzy search, pricing tiers, and stock availability in one transactional engine with zero sync lag and $0 external search cost. |
| Trade-offs | Raw SQL (`$queryRaw`) needed for spatial `ST_DWithin` / `ST_Distance` queries alongside Prisma ORM. |
| Consequences | Zero stale-index bugs between stock decrements and catalog visibility. |

### ADR-003: Supabase Transaction Pooler (`max: 3`) for Vercel Lambdas

| Status | Accepted |
| --- | --- |
| Context | Ephemeral Vercel lambdas can spawn dozens of concurrent instances and exhaust Supabase free-tier connection slots. |
| Decision | Use Supabase Transaction Pooler (`port 6543`) in production with `pg.Pool` capped at `max: 3`, `idleTimeoutMillis: 10_000`, `allowExitOnIdle: true`, cached on `globalThis`. |
| Alternatives | Direct port 5432 connections; Prisma Accelerate (paid). |
| Rationale | Predictable per-lambda socket footprint at $0 cost. |
| Trade-offs | Prisma migrations must still target `DIRECT_URL` (port 5432). |
| Consequences | Stable serverless database connectivity under concurrent load spikes. |

### ADR-004: Sorted `SELECT ... FOR UPDATE` Stock Locking at Checkout

| Status | Accepted |
| --- | --- |
| Context | Two buyers checking out overlapping multi-item carts concurrently can oversell inventory or trigger PostgreSQL AB-BA deadlocks. |
| Decision | Lock all referenced `Product` rows inside a single transaction using `SELECT ... FOR UPDATE` sorted ascending by `product.id`, then re-check `available >= qty` before decrementing. |
| Alternatives | Optimistic version numbers (`updateMany WHERE available >= qty`); Redis distributed locks. |
| Rationale | Deterministic lock ordering eliminates AB-BA deadlocks while guaranteeing `available >= 0` (`INV-01`) inside PostgreSQL. |
| Trade-offs | Slightly higher lock wait time on hot single-SKU flash sales. |
| Consequences | Concurrency race test reliably returns exactly one `201` and one `409 INSUFFICIENT_STOCK`. |

### ADR-005: Two-Phase Self-Pickup Payment Model (5% Advance + Store Balance)

| Status | Accepted |
| --- | --- |
| Context | Indian kirana buyers hesitate to prepay ₹10,000+ online without inspecting grain/oil quality, while sellers refuse unpaid holds due to no-shows. |
| Decision | Charge a clamped 5% advance (`₹100–₹500` per seller) online via Razorpay Checkout to confirm the order, and collect the remaining balance at the store via Razorpay Payment Link after physical inspection. |
| Alternatives | 100% online prepayment; 100% Cash on Pickup. |
| Rationale | Aligns incentives for both buyers and local wholesalers while keeping Razorpay gateway fees low. |
| Trade-offs | Requires a two-stage payment state machine (`CONFIRMED → AWAITING_PAYMENT → READY_FOR_OTP_VERIFICATION`). |
| Consequences | Higher buyer trust and bounded seller no-show protection. |

### ADR-006: Dual Verification (Checkout HMAC + `WebhookLog` `P2002` Idempotency)

| Status | Accepted |
| --- | --- |
| Context | Razorpay webhooks can arrive concurrently, out of order, or several seconds after the buyer returns from Checkout. |
| Decision | Verify Checkout callbacks synchronously via `POST /api/payments/verify` (HMAC-SHA256) AND process webhooks asynchronously using a `@unique` `WebhookLog.razorpayPaymentId` insert catching Prisma `P2002` (namespaced `<event>:<entityId>` for non-capture events). |
| Alternatives | Webhook-only confirmation; read-then-insert idempotency checks. |
| Rationale | Instant UI confirmation for buyers + race-proof, crash-safe reconciliation even if the browser closes mid-UPI. |
| Trade-offs | Both paths must keep `PENDING → CONFIRMED` transitions strictly idempotent. |
| Consequences | Zero duplicate payment captures or double state transitions (`INV-03`). |

### ADR-007: Lazy 15-Minute Hold Expiry + Scheduled Cron Sweep

| Status | Accepted |
| --- | --- |
| Context | Vercel Hobby limits cron schedules to once per day, yet unpaid `PENDING` checkout holds must release stock after 15 minutes. |
| Decision | Run `releaseExpiredHoldsForProduct()` lazily at the start of every checkout touching a product, backed by `GET /api/cron/expire-orders` secured with constant-time `Bearer CRON_SECRET`. |
| Alternatives | Paid QStash / always-on worker VM. |
| Rationale | Guarantees expired holds never block legitimate buyers even without minute-level cron infrastructure. |
| Trade-offs | Adds one lightweight indexed lookup before stock locking. |
| Consequences | Works reliably on Vercel Hobby ($0/month) with zero stranded inventory. |

### ADR-008: Custom 10-Digit Phone + 4-Digit Argon2id PIN Auth

| Status | Accepted |
| --- | --- |
| Context | Kirana shopkeepers frequently lack email addresses and prefer fast mobile-first numeric PIN login over complex passwords. |
| Decision | Authenticate users with 10-digit Indian mobile numbers + 4-digit PIN hashed with Argon2id, backed by a static dummy Argon2 hash on unknown phones to equalize timing, plus 3-layer rate limiting to mitigate the 10,000-PIN keyspace. |
| Alternatives | SMS OTP on every login (ongoing per-SMS cost); email + password. |
| Rationale | Zero recurring SMS cost for a portfolio deployment while preventing brute-force PIN guessing via per-account + per-IP + global DDoS rate limits. |
| Trade-offs | Lower entropy than long passwords; requires strict rate limiting (`accountLimiter`). |
| Consequences | Fast login UX with documented brute-force defenses. |

### ADR-009: Atomic Refresh Rotation, Path-Scoped Cookies & `kridha_has_session` Flag

| Status | Accepted |
| --- | --- |
| Context | `kridha_refresh` is strictly `HttpOnly` + `path: "/api/auth"` so it is never sent on ordinary requests, which initially caused `proxy.ts` to bounce users with expired 15m access cookies to `/login` when visiting `/profile/cart`. |
| Decision | Rotate refresh tokens via atomic conditional `UPDATE` (revoking the entire token family on reuse), and pair `kridha_refresh` with a non-secret 7-day `HttpOnly` `kridha_has_session=1` (`path: "/"`) presence flag read by `proxy.ts` so protected pages mount and trigger single-flight Axios refresh silently. |
| Alternatives | Setting `kridha_refresh` to `path: "/"` (broader cookie exposure); server-side DB lookups in middleware. |
| Rationale | Preserves least-privilege path scoping on the actual refresh secret while eliminating jarring mid-session redirects. |
| Trade-offs | Three cookies (`kridha_access`, `kridha_refresh`, `kridha_has_session`) must be cleared atomically on logout. |
| Consequences | Seamless 7-day sessions with zero DB hits in `proxy.ts`. |

### ADR-010: Isolated Admin Surface (`AdminUser`, `ADMIN_JWT_SECRET`, `kridha_admin`)

| Status | Accepted |
| --- | --- |
| Context | Admin accounts approve KYC, decrypt seller bank details, and suspend stores; compromising a normal buyer JWT must never escalate to admin. |
| Decision | Store admins in a dedicated `AdminUser` table with bcrypt-12 passwords, brute-force account lockout, a distinct `ADMIN_JWT_SECRET`, and a dedicated `kridha_admin` cookie verified exclusively on `/admin/*` and `/api/admin/*`. |
| Alternatives | Adding `ADMIN` to `User.roles`. |
| Rationale | Cryptographic separation prevents role-escalation bugs and isolates admin audit logging. |
| Trade-offs | Requires a separate `/admin/login` flow and context-aware 404 Admin Logout guard. |
| Consequences | Zero shared trust boundary between marketplace users and platform operators. |

### ADR-011: AES-256-GCM Field-Level Encryption for Seller KYC & Bank Details

| Status | Accepted |
| --- | --- |
| Context | Storing raw seller PAN, GST, and bank account numbers in PostgreSQL exposes sensitive financial PII if a database dump or read replica leaks. |
| Decision | Encrypt `panNumber`, `gstNumber`, and `accountNumber` at the application boundary using AES-256-GCM (`enc:v1:<iv>:<tag>:<ciphertext>`) with a random 96-bit IV per write and `FIELD_ENCRYPTION_KEY`. Mask outputs for sellers and `REVIEWER` admins. |
| Alternatives | Plaintext with DB disk encryption only; PostgreSQL `pgcrypto`. |
| Rationale | Application-layer authenticated encryption detects ciphertext tampering (auth tag verification) and works identically across local Docker and Supabase. |
| Trade-offs | Encrypted fields are not directly SQL-searchable; key rotation requires re-encryption migration. |
| Consequences | Even a raw SQL dump reveals no usable seller bank account or PAN numbers. |

### ADR-012: Fail-Open Dual-Mode Redis (Upstash HTTP + Local Docker TCP)

| Status | Accepted |
| --- | --- |
| Context | Vercel serverless cannot hold persistent TCP Redis pools, while local dev uses Docker Redis; a transient Redis outage should not halt shopping. |
| Decision | Auto-select Upstash HTTP Redis when `UPSTASH_REDIS_REST_URL` is configured, else local TCP Redis with `connectTimeout: 1_000` (skipped during `phase-production-build`). All cache and rate-limit helpers catch errors and fail open. |
| Alternatives | Fail closed on Redis errors; Postgres-only caching. |
| Rationale | Smooth local-to-Vercel portability with high browsing availability. |
| Trade-offs | Rate limits degrade during a Redis outage (logged as `ERROR` and tracked via metrics for alerting). |
| Consequences | Zero build noise and resilient storefront uptime. |

### ADR-013: Explicit IST (`Asia/Kolkata`) Business-Time Engine

| Status | Accepted |
| --- | --- |
| Context | Vercel functions run in UTC, whereas Indian store pickup windows (`07:00–11:00`), active weekdays, and cancellation refund cutoffs operate in IST (UTC+5:30). |
| Decision | Centralize all business-day and pickup-window conversions in `src/lib/time.ts` (`istTimeToUTCDate`, `todayMidnightIST`, `isTodayInIST`, `istDayOfWeek`) using exact UTC+5:30 math rather than host-locale `Date` methods. |
| Alternatives | Relying on server local timezone; storing naive local timestamps. |
| Rationale | Prevents midnight wrap-around bugs (e.g., 04:00 IST falling on the previous UTC day) and guarantees deterministic refund-tier calculations. |
| Trade-offs | Every date-sensitive service and test must route through `src/lib/time.ts`. |
| Consequences | Identical behavior on Windows IST dev laptops and UTC Vercel lambdas. |

### ADR-014: CSPRNG Delivery OTP Never Exposed to Sellers & Cleared on Verify (`INV-06`)

| Status | Accepted |
| --- | --- |
| Context | A 4-digit delivery OTP proves the buyer physically accepted the goods at the store; leaking it in seller APIs or allowing unlimited guesses would allow fraudulent completion. |
| Decision | Generate OTPs via `crypto.randomInt(1000, 10000)`, strip `deliveryOtp` from all seller-role API projections, enforce max 5 failed attempts, and atomically verify + null out `deliveryOtp` under a row lock in `verifyDeliveryOtpAtomic`. |
| Alternatives | `Math.random()`; client-side OTP comparison. |
| Rationale | Cryptographic unpredictability + server-side one-time consumption protects payout release. |
| Trade-offs | Requires buyers to read the OTP from their `/profile/orders/[id]` screen at pickup. |
| Consequences | Prevents premature or replayed payout triggers. |

### ADR-015: Platform Economics Driven by Singleton `PlatformConfig`

| Status | Accepted |
| --- | --- |
| Context | Hardcoding minimum orders, platform fees, or advance caps across scattered files causes drift between UI previews and server settlement. |
| Decision | Store authoritative defaults in `PlatformConfig` (`minOrderAmountPerSeller=₹1,000`, `platformFeePercent=2%` clamped `₹10–₹500`, `advancePercent=5%` clamped `₹100–₹500`) read by `orderService.create`, mirrored by pure helpers in `src/lib/pricing.ts` (`calcAdvance`, `calcPlatformFee`, `calcUnitPrice`, `applyDeal`) for UI transparency. |
| Alternatives | Hardcoded constants per route. |
| Rationale | Keeps Product Detail, Cart, Checkout, and server `Order`/`SubOrder` ledgers aligned to the paise. |
| Trade-offs | Changing `PlatformConfig` in DB requires updating client preview defaults if altered dynamically. |
| Consequences | Full fee and advance transparency before checkout. |

### ADR-016: Signed Direct-to-Cloudinary Uploads with Owner-Verified Deletion

| Status | Accepted |
| --- | --- |
| Context | Proxying multi-megabyte product/store images through Vercel lambdas wastes bandwidth and hits serverless payload limits, while unsigned deletion creates an IDOR vulnerability. |
| Decision | Issue short-lived authenticated signatures via `POST /api/upload/sign` scoped to user/seller folders (`avatars`, `stores`, `products`), upload directly from browser to Cloudinary, and verify asset ownership before calling Cloudinary destroy in `DELETE /api/upload/destroy`. |
| Alternatives | Multipart uploads through Next.js API routes; S3 presigned URLs. |
| Rationale | Offloads binary transfer from Vercel while closing Cloudinary IDOR vectors. |
| Trade-offs | Orphaned uploads remain possible if a user uploads an image and abandons the modal without saving. |
| Consequences | Fast image uploads with strict tenant ownership checks. |

### ADR-017: Serverless OpenTelemetry (`@vercel/otel`) + Prometheus `/api/metrics`

| Status | Accepted |
| --- | --- |
| Context | Sentry adds paid-tier dependency overhead and does not provide Prometheus/OTLP metrics needed to trigger Grafana Cloud alerts into the external IMS project. |
| Decision | Remove Sentry; instrument Kridha with `@vercel/otel` (`src/instrumentation.ts`), trace-correlated Pino JSON logging (`traceId`/`spanId`), Prometheus text output (`GET /api/metrics`), edge-safe UUID instance IDs (`globalThis.crypto.randomUUID()`), non-blocking OTLP cumulative metric pushes to Grafana Cloud Mimir in Next.js `after()`, and an AWS EventBridge + Lambda (`kridha-ims-monitor`) poller hitting `/api/internal/health` to open/resolve IMS incidents. |
| Alternatives | Sentry SaaS; Vercel Pro Log Drains (paid). |
| Rationale | 100% free tier ($0/month) end-to-end observability, tracing, and automated incident detection. |
| Trade-offs | In-memory Prometheus counters reset on lambda cold starts (mitigated by OTLP cumulative pushes + rolling Redis telemetry buckets). |
| Consequences | Verified Grafana Mimir ingestion and live AWS EventBridge/Lambda → IMS incident alerting. |

### ADR-018: Declarative Data Fetching (TanStack Query) & Zero-`useEffect` Client Loaders

| Status | Accepted |
| --- | --- |
| Context | React 19's strict compiler/lint rules (`react-hooks/set-state-in-effect`, `react-hooks/purity`) flag cascading renders and impure render calls common in `useEffect`-heavy pages. |
| Decision | Standardize client data fetching, polling (`/health`), and post-registration auth verification (`AuthGuard`) on TanStack Query, use Next.js `<Script>` + event-driven click loading for Razorpay (`/pay`), and use pure `dataUpdatedAt` / ref-debounced handlers instead of `useEffect`. |
| Alternatives | Manual `useEffect` + `fetch` + `useState` lifecycles. |
| Rationale | Eliminates React StrictMode double-fetch races, stale closures, and ESLint purity errors. |
| Trade-offs | Requires disciplined TanStack Query cache invalidation (`AUTH_QUERY_KEY`, `["cart"]`, `["orders"]`) after mutations. |
| Consequences | Cleaner React 19 compliance and noticeably snappier client navigation.

---

## Verified Production Load-Testing Benchmarks (k6)

All benchmarks ran against live production (`https://kridha-marketplace.vercel.app`) with middleware, Upstash Redis rate limiting, and Supabase PostgreSQL active (no layer bypasses):

| Run / Configuration | Load Profile | Throughput | `5xx` / `503` | `429` Rate Limit | Latency (p95) | Key Finding |
| --- | --- | --- | --- | --- | --- | --- |
| **Pre-alignment (`iad1` → `ap-south-1`)** | 8,022 reqs, 9.5 min, peak 50 VUs (single IP) | 14.05 req/s | `0.00%` (`0`) | `89.30%` | `2,859 ms` (`expected_response:true`) | Cross-ocean RTT inflated uncached DB/health latency; 121 TCP/TLS/EOF drops (~1.5%). |
| **Post-alignment Phase A (`bom1` → `ap-south-1`)** | 582 reqs, 60s, 6 VUs (single IP) | 9.49 req/s | `0.00%` (`0`) | `65.63%` | Products `166.09 ms`, Deals `161.26 ms`, Health `159.05 ms` | Moving Vercel functions to Mumbai (`bom1`) eliminated cross-ocean overhead. |
| **Post-alignment Phase B (`bom1` → `ap-south-1`)** | 28,814 reqs, 2m45s, 5 → 150 VUs (single IP) | 173.99 req/s | `0.00%` (`0`) | `98.10%` | Products `125.52 ms`, Deals `126.80 ms`, Health `130.72 ms` | Rate limiter shielded PostgreSQL from saturation; 440 transport/timeout drops (~1.53%) at peak burst. |
