# Kridha — CTO / Founder Technical Interview Bank (100 Questions)

## 1. Repository Analysis Summary

- **Architecture:** Full-stack TypeScript modular monolith built on **Next.js 16 App Router** (React 19, Tailwind CSS, TanStack Query) with 58 REST route handlers (`route → service → repo`), targeting **Vercel Serverless Functions**.
- **Data & Spatial Layer:** **PostgreSQL 16 + PostGIS** (Supabase Transaction Pooler `max: 3` per lambda in production; Docker locally) with GiST spatial radius search (1–50 km), `pg_trgm` bilingual fuzzy search, and sorted `SELECT ... FOR UPDATE` checkout stock locks.
- **Payments & Settlement:** Two-phase **Razorpay** flow (5% clamped online booking advance ₹100–₹500 → physical store inspection → remaining balance Payment Link → CSPRNG 4-digit OTP handoff → net `Payout` ledger minus 2% clamped platform fee ₹10–₹500), with HMAC-SHA256 Checkout verification and `WebhookLog` `P2002` idempotency.
- **Security & Isolation:** Custom 10-digit phone + 4-digit Argon2id PIN auth with atomic refresh rotation & `kridha_has_session` 7-day seamless sessions; completely isolated Admin surface (`AdminUser`, bcrypt-12, `ADMIN_JWT_SECRET`, `kridha_admin`, `REVIEWER` vs `SUPER_ADMIN`, `AdminAuditLog`); **AES-256-GCM** at-rest encryption for seller PAN/GST/bank numbers; 3-layer Upstash Redis rate limiting (fail-open).
- **Observability & Testing:** `@vercel/otel`, Prometheus `/api/metrics`, trace-correlated Pino JSON logs, live `/health` dashboard (prepared for Grafana Cloud → IMS alerting), **81/81 passing Jest tests** (60 unit, 4 live Supertest integration, 17 live RBAC security), and 5 k6 load scripts.

## 2. Topic Priority Index

| Rank | Topic | Priority | Primary Codebase Area | Why It Matters |
| ---: | --- | --- | --- | --- |
| 1 | Concurrency, Sorted Stock Locks & Lazy Expiry | Critical | `src/services/order.service.ts, src/lib/expiry.ts` | Inventory overselling and checkout deadlocks are the single most classic e-commerce systems-engineering failure mode. |
| 2 | Two-Phase Razorpay Payments, Webhooks & Idempotency | Critical | `src/services/payment.service.ts, src/lib/razorpay.ts, src/app/api/webhooks/razorpay/route.ts` | Payment bugs cause direct financial loss, double captures, or stuck orders. CTOs probe HMAC safety, race conditions, and webhook retries. |
| 3 | Authentication, Atomic Refresh Rotation & Dual-Surface Isolation | Critical | `src/proxy.ts, src/services/auth.service.ts, src/services/token.service.ts, src/lib/cookies.ts` | Auth flaws lead to account takeover, privilege escalation, or broken UX loops. Kridha implements custom dual-surface JWT auth with strict cookie scoping. |
| 4 | Data Protection, AES-256-GCM Encryption & IDOR Defenses | Critical | `src/lib/crypto.ts, src/app/api/upload/, src/services/payment.service.ts` | Kridha stores real Indian financial PII (PAN, GST, bank accounts), delivery OTPs, and user-uploaded Cloudinary media. |
| 5 | PostGIS Spatial Search, Trigram Discovery & Caching | High | `src/repo/product.repo.ts, src/lib/postgis.ts, src/lib/redis.ts` | Hyperlocal discovery is Kridha's core buyer experience and the heaviest read workload on PostgreSQL. |
| 6 | PostgreSQL Schema Design, Prisma 7 & Supabase Pooling | High | `prisma/schema.prisma, src/lib/db.ts, prisma/seed.ts` | Database pooling, schema invariants, and migration discipline determine whether a serverless app survives real concurrency. |
| 7 | IST Timezone Engine, Pickup Windows & Refund Policy | High | `src/lib/time.ts, src/lib/refund.ts, src/services/cart.service.ts` | UTC-vs-IST bugs silently break Indian pickup slots and refund calculations the moment an app deploys from a local Windows machine to UTC Vercel servers. |
| 8 | Next.js 16 App Router, React 19 Purity & Frontend UX | High | `src/app/**, src/components/**, src/hooks/useAuth.ts` | Production full-stack engineers own both backend invariants and frontend reliability—React 19 strict rules, caching, responsive UX, and bilingual design. |
| 9 | Serverless Observability, OpenTelemetry & Grafana → IMS Alerting | High | `src/instrumentation.ts, src/lib/logger.ts, src/lib/metrics.ts, src/app/health/page.tsx` | Kridha is explicitly designed to act as a live production alert source feeding Grafana Cloud and your external Incident Management System (IMS). |
| 10 | Testing Strategy, Load Testing & Production Operations | High | `_tests_/**, jest.config.ts, package.json` | A portfolio project stands out to hiring managers when every core claim is backed by reproducible unit, integration, security, and load tests. |

## 3. 100 Technical Deep-Dive Questions (with 2 Follow-Ups & Hints Each)

### Topic 01: Concurrency, Sorted Stock Locks & Lazy Expiry
**Priority:** Critical · **Primary files:** `src/services/order.service.ts, src/lib/expiry.ts`

> **Why a CTO asks this:** Inventory overselling and checkout deadlocks are the single most classic e-commerce systems-engineering failure mode.

**Q1. Walk through how Kridha prevents two buyers from buying the last unit of a product simultaneously.**
- *Follow-up 1:* What happens if Buyer A and Buyer B have overlapping 2-item carts in opposite orders (Product X + Y vs Y + X)?
- *Follow-up 2:* Why didn't you use an application-level `if (product.available >= qty)` check before `prisma.product.update`?
- **Hint / Talking Points:** Trace `orderService.create`: lazy expiry -> sort unique `productId`s ascending -> `SELECT ... FOR UPDATE` inside `prisma.$transaction` -> re-check `available >= qty` -> decrement -> commit. Sorting IDs prevents AB-BA deadlocks; check-then-update without row lock has a classic TOCTOU race.

**Q2. Why does Kridha run lazy 15-minute hold expiry right inside `orderService.create` instead of relying only on cron?**
- *Follow-up 1:* What is the trade-off of running lazy expiry on the hot checkout path?
- *Follow-up 2:* How do you prevent lazy expiry and `GET /api/cron/expire-orders` from restoring stock twice for the same expired SubOrder?
- **Hint / Talking Points:** Vercel Hobby limits scheduled crons to once/day, so lazy expiry ensures unpaid 15m holds never block legitimate buyers. Double-restore is prevented via conditional `updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED' } })` inside a transaction—only the transaction that gets `count === 1` increments stock.

**Q3. What happens if PostgreSQL commits the stock decrement and `PENDING` SubOrders, but `rz.orders.create()` throws a network error?**
- *Follow-up 1:* What if the compensating stock-rollback transaction itself fails due to a DB blip?
- *Follow-up 2:* Why do you clear `CartItem`s in `createFromCart` only after `orderService.create()` succeeds?
- **Hint / Talking Points:** Razorpay calls must happen outside DB transactions to avoid holding locks across network I/O. On Razorpay error, Kridha runs a compensating `$transaction` restoring `available` and cancelling SubOrders, logs a `CRITICAL` error if rollback fails, and keeps the cart intact so the buyer can retry cleanly.

**Q4. Explain why Kridha creates `PENDING` orders before opening the Razorpay modal instead of creating the order only after payment succeeds.**
- *Follow-up 1:* How does this design interact with UPI payments where the user closes the browser before callback returns?
- *Follow-up 2:* Could an attacker exhaust all stock by opening checkouts and never paying?
- **Hint / Talking Points:** Razorpay Orders require a server receipt ID upfront, and inventory must be locked during the payment window to prevent two buyers paying for the last unit. Unpaid holds expire in 15m; rate limits + auth + ₹1,000 minimum curb griefing, and a future per-buyer max-concurrent-PENDING cap hardens it further.

**Q5. How does Kridha guarantee `available` never goes negative even if a buyer submits the same product twice in one direct `POST /api/orders` payload?**
- *Follow-up 1:* What happens if a product is soft-deleted (`deletedAt != null`) mid-checkout?
- *Follow-up 2:* How would you test this concurrency guarantee without flaky `setTimeout` sleeps?
- **Hint / Talking Points:** `uniqueProductIds` deduplicates lock targets and aggregates/validates against locked rows; `findMany` filters `productStatus: 'ACTIVE', deletedAt: null`. In `_tests_/integration/orders.test.ts`, two parallel Supertest `Promise.all` requests race on a 1-unit temporary product asserting `[201, 409]` and `available === 0`.

**Q6. Why did you enforce `(quantity - minOrderQuantity) % unitIncrement === 0` on both Cart and Order services?**
- *Follow-up 1:* What bug happened when seeded Tier 2 used `minOrderQuantity * 4 + 1` (e.g., 201 kg with min 50, step 10)?
- *Follow-up 2:* Why use floating-point tolerance (`Math.abs(steps - Math.round(steps)) > 1e-6`) instead of raw `%`?
- **Hint / Talking Points:** Wholesale goods ship in fixed pack/sack increments (e.g., +10 kg or +0.5 L). Raw `%` breaks on fractional increments like `0.5` or `0.25` due to IEEE-754 precision. We aligned seed tiers to `tier1Max + unitIncrement` and added `snapToValidStep()` on PDP tier buttons.

**Q7. Walk through the exact lock scope during `PATCH /api/orders/[id]/cancel`.**
- *Follow-up 1:* What happens if Buyer and Seller click Cancel at the exact same millisecond?
- *Follow-up 2:* Why does cancelling a `PENDING` order produce `refundAmount = 0` whereas cancelling a `CONFIRMED` order creates a `Refund` row?
- **Hint / Talking Points:** `orderService.cancel` runs a conditional `updateMany({ where: { id, status: sub.status } })` inside `$transaction`; if `count === 0`, the loser aborts without double-restoring stock or creating a second Refund. `PENDING` orders have no `PAID` advance payment.

**Q8. How do you enforce the ₹1,000 per-seller minimum order in a multi-seller cart?**
- *Follow-up 1:* Why enforce it per seller rather than across the entire cart total?
- *Follow-up 2:* Where does the ₹1,000 number live so frontend and backend stay in sync?
- **Hint / Talking Points:** Each seller receives an independent `SubOrder` and incurs fixed handling/settlement costs. `PlatformConfig.minOrderAmountPerSeller` is enforced server-side in `orderService.create` (`400 BELOW_MINIMUM_ORDER`) and mirrored on `/profile/cart` and `/checkout` with per-seller shortfall banners.

**Q9. What happens if a seller updates a product's price tiers while a buyer already has that item in their cart?**
- *Follow-up 1:* Which price wins at checkout: `CartItem.unitPrice` snapshot or live `PriceTier`?
- *Follow-up 2:* How does `OrderItem` protect historical accounting after checkout?
- **Hint / Talking Points:** `orderService.create` always recomputes live `PriceTier` + active `Deal` from PostgreSQL inside checkout (never trusting client or stale cart snapshots), then freezes the final `unitPrice` and `subTotal` on immutable `OrderItem` rows.

**Q10. If Kridha hits 10x traffic on a single flash-sale SKU, where does `SELECT ... FOR UPDATE` become a bottleneck and how would you evolve it?**
- *Follow-up 1:* Compare pessimistic row locking vs optimistic `UPDATE ... WHERE available >= qty` vs Redis Lua stock reservation.
- *Follow-up 2:* What PostgreSQL metrics would prove row-lock contention vs connection-pool exhaustion?
- **Hint / Talking Points:** Hot-SKU serialization causes lock-wait queues and holds `pg.Pool` slots (`max: 3` per lambda). Optimistic conditional `UPDATE` removes long locks; watch `pg_stat_activity` `Lock` wait events vs pool acquisition wait times before changing locking semantics.

### Topic 02: Two-Phase Razorpay Payments, Webhooks & Idempotency
**Priority:** Critical · **Primary files:** `src/services/payment.service.ts, src/lib/razorpay.ts, src/app/api/webhooks/razorpay/route.ts`

> **Why a CTO asks this:** Payment bugs cause direct financial loss, double captures, or stuck orders. CTOs probe HMAC safety, race conditions, and webhook retries.

**Q11. Walk through Kridha's complete two-phase Razorpay flow from advance booking to final store settlement.**
- *Follow-up 1:* Why is there both `POST /api/payments/verify` AND `POST /api/webhooks/razorpay`?
- *Follow-up 2:* What happens if both fire at the exact same millisecond for the same advance payment?
- **Hint / Talking Points:** Phase 1: `orders.create` -> Checkout modal -> `/api/payments/verify` (instant UI confirmation) + `payment.captured` webhook (crash-safe backup) both transition `PENDING -> CONFIRMED` idempotently. Phase 2: Seller issues Payment Link (`remainingAmount`) -> `payment_link.paid` webhook -> CSPRNG OTP -> `COMPLETED` + `Payout`.

**Q12. Why must `POST /api/webhooks/razorpay` read `await req.text()` before `JSON.parse()`?**
- *Follow-up 1:* What happens if you pass `signature` and `expected` of different lengths directly into `crypto.timingSafeEqual()`?
- *Follow-up 2:* Why does Kridha return HTTP `200` even for invalid signatures or handler errors?
- **Hint / Talking Points:** HMAC-SHA256 is computed over exact raw UTF-8 bytes; JSON parsing/re-serialization alters whitespace/key order. `timingSafeEqual` throws `RangeError` on mismatched lengths, so `timingSafeHexEqual` checks `recvBuf.length !== expBuf.length` first. Returning `200` stops Razorpay's exponential retry storms on permanently malformed/duplicate events.

**Q13. Explain how `WebhookLog` prevents concurrent duplicate webhook deliveries from double-processing (`INV-03`).**
- *Follow-up 1:* Why did a `findUnique()` followed by `create()` fail under k6 concurrency tests?
- *Follow-up 2:* Why does `extractWebhookIdempotencyKey` use raw `paymentId` for `payment.captured` but `<event>:<entityId>` for other events?
- **Hint / Talking Points:** Read-then-insert races allow two simultaneous deliveries to both see `null`. Inserting directly into `WebhookLog` (`razorpayPaymentId @unique`) and catching Prisma `P2002` lets PostgreSQL serialize the race atomically. Namespacing prevents `payment.captured` and `payment.dispute.created` for the same `paymentId` from colliding.

**Q14. What happens when a Razorpay Payment Link expires before the buyer finishes paying the remaining balance?**
- *Follow-up 1:* How does the seller recover without cancelling the entire order?
- *Follow-up 2:* How do you avoid Razorpay duplicate `reference_id` errors when generating a second link for the same `SubOrder`?
- **Hint / Talking Points:** `payment_link.expired` webhook reverts `AWAITING_PAYMENT -> CONFIRMED` and clears `paymentLinkId/Url`. `requestRemainingPayment` appends a base-36 timestamp suffix (`${sub.shortId}-${Date.now().toString(36).slice(-4)}`) so re-issued links have fresh unique references.

**Q15. How is the Razorpay Checkout signature verified in `POST /api/payments/verify` vs webhook verification?**
- *Follow-up 1:* Which Razorpay secret signs Checkout callbacks vs Webhooks, and what happens if you mix them up?
- *Follow-up 2:* Why must the server verify that the verified `razorpayOrderId` belongs to the authenticated buyer's order?
- **Hint / Talking Points:** Checkout signs `razorpayOrderId + '|' + razorpayPaymentId` with `RAZORPAY_KEY_SECRET`; webhooks sign the raw JSON body with `RAZORPAY_WEBHOOK_SECRET`. Binding the order to `userId` prevents cross-order payment substitution.

**Q16. How does Kridha handle `LOAD_TEST_MODE` safely so a dev bypass can never leak into production?**
- *Follow-up 1:* What happened when `LOAD_TEST_MODE='true'` was left in `.env` during manual testing?
- *Follow-up 2:* How did you harden `/pay` to diagnose `mock_order` and avoid React 19 StrictMode script bugs?
- **Hint / Talking Points:** `orderService.create` gates the mock bypass behind `NODE_ENV !== 'production' && LOAD_TEST_MODE === 'true'`. On `/pay`, we replaced `useEffect` script injection with Next.js `<Script strategy='afterInteractive'>` + click-time `ensureRazorpayLoaded()` and surfaced an explicit banner when `razorpayOrderId === 'mock_order'`.

**Q17. Explain how Kridha calculates and displays the 2% platform fee and 5% advance across multi-seller checkouts.**
- *Follow-up 1:* Is the 2% platform fee added on top of the buyer's total or deducted from the seller's payout?
- *Follow-up 2:* How do you prevent floating-point drift (e.g., `₹599.0300000000001`) when converting INR to Razorpay paise?
- **Hint / Talking Points:** `PlatformConfig` clamps platform fee to `[₹10, ₹500]` (2%) and advance to `[₹100, ₹500]` (5%) per seller. Fee is included in buyer total and deducted from seller `Payout` (`totalAmount - platformFee`). `roundMoney()` uses `Math.round((n + Number.EPSILON) * 100) / 100` and Razorpay uses `Math.round(amount * 100)`.

**Q18. Why is `Payout.subOrderId` marked `@unique` in Prisma?**
- *Follow-up 1:* What happens if `GET /api/cron/transfer-advances` runs twice in parallel?
- *Follow-up 2:* Why doesn't Kridha invoke live Razorpay `.refund()` API calls in test mode?
- **Hint / Talking Points:** Unique `subOrderId` ensures at most one Payout per completed SubOrder. Cron settlement should transition `PENDING -> PROCESSING` conditionally so two cron runs don't double-pay. Refunds are recorded in the server-calculated `Refund` ledger because Razorpay developer test accounts restrict live automated payout/refund rails.

**Q19. How does Kridha handle Razorpay chargeback / dispute webhooks (`payment.dispute.created/won/lost`)?**
- *Follow-up 1:* What state does the `SubOrder` move to on a dispute, and does it affect existing Payouts?
- *Follow-up 2:* What observability signal should alert the operations team on disputes?
- **Hint / Talking Points:** `payment.dispute.created` logs via namespaced key `payment.dispute.created:<disputeId>`, marks the SubOrder `DISPUTED`, and writes `OrderStatusHistory`. In Phase 18, `kridha_payments_errors_total{type='dispute'}` will trigger a high-severity Grafana alert into IMS.

**Q20. Why did you build `src/lib/pricing.ts` as pure functions shared by both backend services and frontend components?**
- *Follow-up 1:* What is the security boundary if a malicious client manipulates the frontend preview?
- *Follow-up 2:* How are pricing edge cases tested?
- **Hint / Talking Points:** Shared pure functions eliminate display-vs-charge drift across PDP, Cart, and Checkout, while server services (`cart.service.ts`, `order.service.ts`) always recompute authoritatively from DB `PriceTier`, `Deal`, and `PlatformConfig`. Covered by `_tests_/unit/pricing.test.ts` and `_tests_/unit/payments.test.ts`.

### Topic 03: Authentication, Atomic Refresh Rotation & Dual-Surface Isolation
**Priority:** Critical · **Primary files:** `src/proxy.ts, src/services/auth.service.ts, src/services/token.service.ts, src/lib/cookies.ts`

> **Why a CTO asks this:** Auth flaws lead to account takeover, privilege escalation, or broken UX loops. Kridha implements custom dual-surface JWT auth with strict cookie scoping.

**Q21. Walk through Kridha's dual-surface authentication architecture (User vs Admin).**
- *Follow-up 1:* Why not just add an `ADMIN` enum value to `User.roles`?
- *Follow-up 2:* What happens if a logged-in Seller sends their `kridha_access` cookie to `GET /api/admin/sellers`?
- **Hint / Talking Points:** Users live in `User` (Argon2id PIN, `JWT_SECRET`, `kridha_access`/`kridha_refresh`), while Admins live in `AdminUser` (bcrypt-12 password, `ADMIN_JWT_SECRET`, `kridha_admin`). A Seller hitting `/api/admin/sellers` receives `401 UNAUTHENTICATED` because `proxy.ts` only checks `kridha_admin` on `/api/admin/*`.

**Q22. How do you protect a 4-digit numeric PIN (only 10,000 combinations) from brute-force attacks?**
- *Follow-up 1:* Why use Argon2id AND a static dummy Argon2 hash on unknown phone numbers?
- *Follow-up 2:* What happens if an attacker rotates IPs to bypass per-IP rate limiting on login?
- **Hint / Talking Points:** Three defenses combine: (1) slow memory-hard Argon2id hashing + constant-time dummy hash check prevents phone enumeration; (2) Layer-2 `accountLimiter` keys on `account:sha256(phone)` regardless of IP; (3) Layer-3 `globalAuthLimiter` caps aggregate auth floods.

**Q23. Explain the expired-access redirect bug you hit when visiting `/profile/cart`, and how `kridha_has_session` solved it.**
- *Follow-up 1:* Why couldn't you simply change `kridha_refresh`'s cookie `Path` from `/api/auth` to `/`?
- *Follow-up 2:* How does `AuthPage.tsx` prevent already-refreshable users from getting stranded on `/login`?
- **Hint / Talking Points:** `kridha_refresh` is path-scoped to `/api/auth` so the secret isn't transmitted on every page/asset request; thus `proxy.ts` couldn't see it on `/profile/cart` after 15m. Adding a non-secret 7d `HttpOnly` flag `kridha_has_session=1` (`Path=/`) lets `proxy.ts` allow the page to mount so Axios silently refreshes on first 401. `AuthPage` also redirects via `useAuth()` if already logged in.

**Q24. Trace atomic refresh-token rotation and reuse detection in `tokenService.rotateTokens()`.**
- *Follow-up 1:* What happens if two browser tabs call `POST /api/auth/refresh` at the exact same millisecond?
- *Follow-up 2:* Why did your logs show `WARN: IP changed on token refresh (originalIp: unknown, newIp: ::1)` and how did you fix it?
- **Hint / Talking Points:** Rotation conditionally marks the matching `tokenHash` revoked (`updateMany WHERE tokenHash AND revoked=false`) and mints a new pair; if a previously revoked token is presented again, all sessions for `userId` are revoked. The Axios client uses a single-flight refresh queue so parallel tabs share one refresh call. IP mismatch came from `/login` reading only `x-real-ip` while `/refresh` read `x-forwarded-for` first.

**Q25. Why does `src/proxy.ts` return `401 UNAUTHENTICATED` JSON on expired `/api/*` requests instead of issuing a `307` redirect to `/api/auth/refresh`?**
- *Follow-up 1:* What broke on `/admin/login` before you added the `if (!pathname.startsWith('/api/')) return NextResponse.next()` guard?
- *Follow-up 2:* Why does `proxy.ts` verify JWTs without hitting PostgreSQL?
- **Hint / Talking Points:** Axios interceptors expect HTTP `401` to trigger single-flight refresh and replay POST bodies (307 redirects break CORS/fetch semantics and lose mutation clarity). `/admin/login` fell through block `0a` into the API JWT gate and returned 401 JSON. Stateless JWT verification keeps middleware latency sub-millisecond.

**Q26. What happens right after an existing Buyer completes `/seller-registration` so they aren't bounced back by `AuthGuard requireSeller`?**
- *Follow-up 1:* Why did `/profile/dashboard` initially still show the 'Become a Seller' banner right after `201`?
- *Follow-up 2:* How does `AuthGuard` handle stale `useAuth()` roles without triggering React 19 `set-state-in-effect` errors?
- **Hint / Talking Points:** `POST /api/auth/register-as-seller` mints fresh cookies with `roles: ['BUYER', 'SELLER']`. `RegisterAsSellerPage` now eagerly calls `qc.fetchQuery({ queryKey: AUTH_QUERY_KEY, staleTime: 0 })` before `router.replace('/seller/dashboard')`, and `AuthGuard` runs a declarative TanStack Query re-verify before redirecting.

**Q27. Why did clicking `/admin/audit` when it was a 404 create a security UX risk?**
- *Follow-up 1:* How does the updated `src/app/not-found.tsx` eliminate that risk?
- *Follow-up 2:* Why did you remove the 5-second auto-redirect countdown from `not-found.tsx`?
- **Hint / Talking Points:** The old 404 auto-redirected admins to `/` where the public Navbar only checks `kridha_access`, leaving an active `kridha_admin` cookie with no Admin Logout button. The new `not-found.tsx` has zero auto-redirect and detects `pathname.startsWith('/admin')` to render **Admin Panel** + **Admin Logout**.

**Q28. Explain the account and seller deletion guards (`DELETE /api/users/me` and `DELETE /api/sellers/profile`).**
- *Follow-up 1:* Why require the user's 4-digit PIN again inside the DELETE body even though they are already authenticated?
- *Follow-up 2:* What happens to historical orders and reviews when a user soft-deletes their account?
- **Hint / Talking Points:** Re-verifying the PIN mitigates unattended-session deletion. Deletion is blocked (`409 ACTIVE_ORDERS_EXIST`) if any non-terminal orders exist so in-flight money/stock isn't orphaned. Soft delete (`deletedAt`) preserves referential integrity for financial records and past SubOrders.

**Q29. How do you prevent open-redirect attacks on `/login?redirect=...`?**
- *Follow-up 1:* Give two payloads an attacker might pass in `?redirect=` that a naive `startsWith('/')` check misses.
- *Follow-up 2:* Where in Kridha is `safeRedirect()` enforced?
- **Hint / Talking Points:** `//evil.com` and `/\evil.com` both start with `/` but redirect cross-origin in browsers. `safeRedirect()` in `AuthPage.tsx` enforces `url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\')` before falling back to `/profile/dashboard`.

**Q30. What happens when an Admin user enters the wrong password repeatedly at `/admin/login`?**
- *Follow-up 1:* Why use bcrypt cost-12 for Admins and Argon2id for Users?
- *Follow-up 2:* How does `src/app/(admin)/admin/admins/page.tsx` display lock status without violating React 19 render purity?
- **Hint / Talking Points:** `AdminUser` tracks `failedAttempts` and sets `lockedUntil` (`403 ADMIN_ACCOUNT_LOCKED`), paired with per-IP `adminAuthLimiter`. Both Argon2id and bcrypt-12 are slow adaptive hashes suited to their credential models. `admins/page.tsx` compares `lockedUntil` against TanStack Query's pure `dataUpdatedAt` instead of calling `Date.now()` in render.

### Topic 04: Data Protection, AES-256-GCM Encryption & IDOR Defenses
**Priority:** Critical · **Primary files:** `src/lib/crypto.ts, src/app/api/upload/, src/services/payment.service.ts`

> **Why a CTO asks this:** Kridha stores real Indian financial PII (PAN, GST, bank accounts), delivery OTPs, and user-uploaded Cloudinary media.

**Q31. Walk through Kridha's AES-256-GCM field encryption format and why GCM was chosen over AES-CBC.**
- *Follow-up 1:* What happens if someone flips a single byte in the stored ciphertext in PostgreSQL?
- *Follow-up 2:* Why is `encryptField()` idempotent on values starting with `enc:v1:` and why does `decryptField()` pass through legacy plaintext?
- **Hint / Talking Points:** GCM provides authenticated encryption (confidentiality + integrity via 128-bit auth tag) with a random 96-bit IV per write (`enc:v1:<iv>:<tag>:<ciphertext>`). Tampering fails `decipher.final()`, logs a security error, and returns `null`. Prefix idempotency prevents double-encryption on updates and supports zero-downtime migration of legacy rows.

**Q32. How do you rotate `FIELD_ENCRYPTION_KEY` without taking Kridha offline?**
- *Follow-up 1:* What breaks if you simply swap `FIELD_ENCRYPTION_KEY` in Vercel env vars?
- *Follow-up 2:* How does the `enc:v1:` version prefix help key rotation?
- **Hint / Talking Points:** Swapping the key breaks decryption of all existing `enc:v1:` rows. Rotation uses a key-ring (`enc:v2:` for new writes, `v1` fallback for reads) plus a background migration script that re-encrypts `enc:v1:` rows to `enc:v2:` before retiring `v1`.

**Q33. Explain the delivery OTP leakage vulnerability fixed in Phase 1 and how `INV-06` is now enforced.**
- *Follow-up 1:* Why can't the frontend simply hide `deliveryOtp` in the Seller UI while still returning it from `GET /api/orders`?
- *Follow-up 2:* What stops a seller from brute-forcing all 10,000 4-digit OTPs via `POST /api/orders/[id]/verify-otp`?
- **Hint / Talking Points:** Any field in the API JSON is visible in DevTools/network logs; a dishonest seller could read the OTP and claim payout without handing over goods. Server projections strip `deliveryOtp` for sellers, generate via `crypto.randomInt`, enforce max 5 attempts (`429 OTP_ATTEMPTS`), and atomically clear `deliveryOtp` on success.

**Q34. How did you close the Cloudinary IDOR vulnerability in `DELETE /api/upload/destroy`?**
- *Follow-up 1:* What could an attacker do if `/api/upload/destroy` accepted any `publicId` from any logged-in user?
- *Follow-up 2:* Why use signed client-direct Cloudinary uploads instead of uploading binary files through Next.js API routes?
- **Hint / Talking Points:** Without ownership checks, User A could delete User B's product/store photos by guessing/scraping `publicId`. Now `destroy` verifies the `publicId` belongs to the authenticated user's avatar, store images, or owned product images. Direct signed uploads avoid Vercel's 4.5 MB serverless body limit.

**Q35. Why does `GET /api/sellers/[id]` exist separately from `GET /api/sellers/profile`?**
- *Follow-up 1:* How does `src/proxy.ts` allow `GET /api/sellers/[id]` publicly without accidentally exposing `/api/sellers/profile` or `/api/sellers/payouts`?
- *Follow-up 2:* What happens if someone queries `/api/sellers/[id]` for a `PENDING` or `DEACTIVATED` seller?
- **Hint / Talking Points:** Public storefronts need non-sensitive store details (name, street, photos, pickup windows, rating, products) with zero PII (no PAN, GST, bank, or phone). `proxy.ts` uses negative lookahead `/^\/api\/sellers\/(?!profile(?:\/|$)|payouts(?:\/|$))[^\/]+$/`. Unverified stores return `404 SELLER_NOT_FOUND`.

**Q36. How does Kridha protect against XSS in user-submitted product descriptions, reviews, and store names?**
- *Follow-up 1:* Where does `safeString()` run, and what does it strip?
- *Follow-up 2:* Is stripping HTML tags in Zod enough by itself, or what else protects the browser?
- **Hint / Talking Points:** `safeString()` in `src/schemas/index.ts` strips `<[^>]*>` tags at the API boundary before DB storage, and React's JSX auto-escaping prevents script injection on render (never using `dangerouslySetInnerHTML` on user text).

**Q37. How are `REVIEWER` vs `SUPER_ADMIN` permissions enforced on Seller KYC inspection?**
- *Follow-up 1:* Why mask `panNumber` (`AB******4F`) and `accountNumber` (`****9012`) for Reviewers?
- *Follow-up 2:* What happens if a Seller edits their bank account number after being verified?
- **Hint / Talking Points:** Least privilege limits sensitive financial PII exposure. `PATCH /api/sellers/profile` automatically resets `bankVerified = false` (or `kycStatus = PENDING` on PAN/GST edits) so an attacker who compromises a seller session cannot silently divert payouts to a new bank account.

**Q38. How does `src/app/api/cron/*` authenticate Vercel Cron requests?**
- *Follow-up 1:* Why use `crypto.timingSafeEqual` for `Bearer CRON_SECRET` instead of `===`?
- *Follow-up 2:* Why were Cron handlers switched to `GET` in Phase 1?
- **Hint / Talking Points:** Vercel Cron invokes configured schedules via `GET` with `Authorization: Bearer <CRON_SECRET>`. Constant-time comparison (`safeEqual`) prevents timing side-channel leaks on the secret token, and `proxy.ts` rejects any missing/invalid header with `401` before reaching the handler.

**Q39. What stops a buyer from submitting fake 5-star reviews or multiple reviews on the same order?**
- *Follow-up 1:* How does seller rating stay accurate when a buyer edits or deletes a review?
- *Follow-up 2:* Why is `GET /api/reviews` public while `POST/PATCH/DELETE` require auth?
- **Hint / Talking Points:** `POST /api/reviews` verifies the `SubOrder` belongs to `userId`, has status `COMPLETED`, and contains `productId`; Prisma enforces `@@unique([subOrderId, productId])`. Creating, editing, or deleting recalculates `SellerProfile.sellerRating` and `sellerRatingCount`.

**Q40. How do you ensure secrets never leak into Pino logs or HTTP 500 error responses?**
- *Follow-up 1:* What does `handleError()` return for an unexpected Prisma or Node.js exception?
- *Follow-up 2:* How do you correlate a user's bug report with server logs without exposing stack traces to the browser?
- **Hint / Talking Points:** Pino logs only safe identifiers (`phoneTail`, `userId`, `requestId`, `traceId`, `spanId`) and never logs PINs, cookies, raw bank numbers, or secrets. `handleError()` logs the full stack server-side and returns a generic `500 INTERNAL_ERROR` envelope.

### Topic 05: PostGIS Spatial Search, Trigram Discovery & Caching
**Priority:** High · **Primary files:** `src/repo/product.repo.ts, src/lib/postgis.ts, src/lib/redis.ts`

> **Why a CTO asks this:** Hyperlocal discovery is Kridha's core buyer experience and the heaviest read workload on PostgreSQL.

**Q41. How does Kridha find nearby products within 1–50 km using PostGIS?**
- *Follow-up 1:* Why use `geography(Point, 4326)` with `ST_DWithin` instead of computing Haversine distance in JavaScript or `WHERE lat BETWEEN ...`?
- *Follow-up 2:* How does the GiST index accelerate `ST_DWithin` queries?
- **Hint / Talking Points:** PostGIS `geography` computes exact spherical earth distances in meters and uses a GiST R-tree bounding-box index to prune far-away stores before exact distance checks, returning `distance_km` sorted cleanly in SQL.

**Q42. How does bilingual search (`q`) work across English and Hindi product names?**
- *Follow-up 1:* Why add `pg_trgm` GIN indexes on `nameEn` and `nameHi`?
- *Follow-up 2:* What happens to query performance when combining `ST_DWithin`, multi-category `ANY($categories)`, `pg_trgm`, and `price_asc` sorting?
- **Hint / Talking Points:** `pg_trgm` breaks text into 3-character trigrams so `ILIKE '%basmati%'` and typo-tolerant similarity searches use GIN indexes rather than full sequential table scans. Under large catalogs, you inspect `EXPLAIN ANALYZE` to ensure PostGIS spatial selectivity runs first.

**Q43. Walk through how multi-category URL filtering (`?category=GRAINS,OIL,SPICES`) flows from browser to SQL.**
- *Follow-up 1:* Why sort category codes before building the React Query key and API query string?
- *Follow-up 2:* How does `categoriesQuery()` in `src/schemas/index.ts` prevent injection or invalid enum crashes?
- **Hint / Talking Points:** Sorting (`['GRAINS', 'OIL'].sort().join(',')`) canonicalizes cache keys across both TanStack Query and Redis so `GRAINS,OIL` and `OIL,GRAINS` hit the same cache entry. Zod `z.preprocess` splits, deduplicates, and validates every value against `ProductCategoryEnum`.

**Q44. Explain Kridha's dual-mode Redis architecture (`src/lib/redis.ts`).**
- *Follow-up 1:* Why does Upstash use HTTP REST in Vercel production instead of standard `node-redis` TCP?
- *Follow-up 2:* Why did `npm run build` emit `ECONNREFUSED 127.0.0.1:6379` before Phase 12, and how did you fix it?
- **Hint / Talking Points:** Vercel serverless lambdas freeze/terminate rapidly and lack persistent TCP socket pooling; Upstash HTTP works statelessly per request. During `next build`, Next.js imports route modules (`NEXT_PHASE === 'phase-production-build'`), so skipping eager local TCP connect eliminates build noise.

**Q45. What is Kridha's cache invalidation strategy when a seller edits a product, adds a deal, or checkout decrements stock?**
- *Follow-up 1:* What happens if Redis goes down during a product feed read or a cart update?
- *Follow-up 2:* Why are TTLs short (`60s` product feed, `300s` product detail, `30s` notifications)?
- **Hint / Talking Points:** `cacheInvalidate.product()`, `.cart()`, etc. purge affected keys after DB commits; short TTLs bound staleness for spatial keys that vary by rounded `(lat, lng)` coordinates. All Redis helpers are fail-open (`catch` -> return `null` -> fall back to PostgreSQL).

**Q46. Why does the frontend round user GPS coordinates to 3 decimal places (`lat.toFixed(3)`, `lng.toFixed(3)`) before querying `/api/products`?**
- *Follow-up 1:* How much geographic distance does `0.001°` represent (~111 meters), and why does that matter for Redis cache hit rates?
- *Follow-up 2:* What fallback happens when a user denies browser geolocation permissions?
- **Hint / Talking Points:** Raw GPS floats have 7+ decimal places, making every request a cache miss; rounding to ~111m buckets dramatically increases cache hits across nearby buyers in the same locality. Denying GPS gracefully falls back to `GORAKHPUR_FALLBACK` (`26.713, 83.330`) with a manual Retry GPS button.

**Q47. How does Kridha prevent SQL injection when using `$queryRaw` for PostGIS spatial queries?**
- *Follow-up 1:* What is the difference between `Prisma.sql` tagged templates (`$queryRaw`) and `$queryRawUnsafe`?
- *Follow-up 2:* Why does `sortBy` use an explicit whitelist switch instead of interpolating the query param?
- **Hint / Talking Points:** Tagged template `$queryRaw` binds all interpolated values as parameterized PostgreSQL `$1, $2` placeholders. SQL identifiers (`ORDER BY` columns/directions) cannot be parameterized, so they are mapped strictly from Zod-validated enums via a closed switch.

**Q48. How does the homepage `LiveMarketplaceShowcase` show Today's Deals and Popular Nearby Goods without adding new DB tables or migrations?**
- *Follow-up 1:* Why did you reuse `GET /api/products?dealActive=true` instead of inventing a bespoke homepage aggregation endpoint?
- *Follow-up 2:* How does `<ProductCard />` guarantee every product always has crisp artwork even if Cloudinary URLs are empty?
- **Hint / Talking Points:** Reusing `/api/products` automatically inherits PostGIS distance, Redis caching, active deal discount math, and exact `ProductCard` DTO typing. `resolveProductImages()` maps missing/broken URLs to deterministic local commodity SVG illustrations in `public/images/products/`.

**Q49. Why does `ProductCard` compute `baseUnitPrice` from `priceTiers` and apply `dealDiscountPercent` once via `applyDeal()`?**
- *Follow-up 1:* What bug happens if `min_price` is already discounted on the server AND the client applies `dealDiscountPercent` again?
- *Follow-up 2:* How do you keep server-sorted `price_asc` consistent with displayed deal-discounted prices?
- **Hint / Talking Points:** Double-discounting misleads buyers by showing a lower price than checkout charges. Always deriving `baseUnitPrice` from `priceTiers` (falling back to `min_price` only if tiers absent) prevents double-discounting, and `GET /api/products` computes effective discounted price for `price_asc`/`price_desc`.

**Q50. How would you scale Kridha's spatial product search from 1 city (50 sellers) to 50 Indian cities (100,000 sellers)?**
- *Follow-up 1:* When would you partition `Product` or introduce H3 geohash bucketing in Redis?
- *Follow-up 2:* Which index would you inspect first with `EXPLAIN (ANALYZE, BUFFERS)`?
- **Hint / Talking Points:** At 100k sellers, use H3 resolution-7/8 hex cells as Redis cache keys, ensure `WHERE productStatus = 'ACTIVE' AND deletedAt IS NULL` is covered by a partial GiST index on `location`, and add read replicas for catalog traffic while keeping checkout writes on primary.

### Topic 06: PostgreSQL Schema Design, Prisma 7 & Supabase Pooling
**Priority:** High · **Primary files:** `prisma/schema.prisma, src/lib/db.ts, prisma/seed.ts`

> **Why a CTO asks this:** Database pooling, schema invariants, and migration discipline determine whether a serverless app survives real concurrency.

**Q51. Why does `src/lib/db.ts` use `DATABASE_URL` (port 6543) in production and `DIRECT_URL` (port 5432) in development/migrations?**
- *Follow-up 1:* What happens on Vercel Serverless if you set `pg.Pool` `max: 20` on Supabase Free Tier?
- *Follow-up 2:* Why cache both `pgPool` and `prisma` on `globalThis` in ALL environments including production?
- **Hint / Talking Points:** Supabase Transaction Pooler (PgBouncer port 6543) multiplexes many short serverless connections; capping `max: 3` per lambda prevents exhausting Supabase's ~60 connection ceiling. Caching on `globalThis` reuses sockets across warm invocations and Next.js HMR reloads.

**Q52. Why does `src/lib/db.ts` configure `ssl: { rejectUnauthorized: true }` for remote hosts and `ssl: false` for localhost?**
- *Follow-up 1:* What vulnerability is introduced if you hardcode `rejectUnauthorized: false` in production?
- *Follow-up 2:* Why keep an explicit `DB_SSL_REJECT_UNAUTHORIZED=false` escape hatch?
- **Hint / Talking Points:** `rejectUnauthorized: false` disables TLS certificate verification, allowing MITM attacks on DB traffic. Local Docker Postgres runs without TLS (`isLocalHost ? false`), while remote Supabase defaults to strict cert verification with an opt-in override only if a container lacks root CAs.

**Q53. Explain why `Order` and `SubOrder` are modeled as a two-level hierarchy.**
- *Follow-up 1:* Why does `Order` have no independent `status` column?
- *Follow-up 2:* How does a single buyer checkout with 3 sellers map to `Order`, `SubOrder`, `Payment`, and `Payout`?
- **Hint / Talking Points:** One `Order` captures the parent checkout and single combined Razorpay advance (`razorpayAdvanceId`), while each seller gets an independent `SubOrder` with its own pickup window, status lifecycle, OTP, refund, and `Payout`. One seller cancelling doesn't corrupt the other two sellers' orders.

**Q54. Why is `prisma/seed.ts` designed to be completely idempotent using deterministic IDs?**
- *Follow-up 1:* What happened when seeded `PriceTier`s were initially upserted with `update: { pricePerUnit }` only?
- *Follow-up 2:* How do deterministic seeded accounts (`9876540001`, `9876540099`, `9876540010`, `9876540011`) simplify integration and security tests?
- **Hint / Talking Points:** Idempotent `upsert` lets devs and CI re-run `npx prisma db seed` safely without duplicate rows. Updating `minQty` and `maxQty` inside `upsert.update` ensured existing seeded DBs received the step-aligned tier fix automatically. Deterministic phone numbers remove brittle env-var IDs from Jest suites.

**Q55. Why did you use `@prisma/adapter-pg` + `pg.Pool` with Prisma 7.8 instead of Prisma's legacy binary engine?**
- *Follow-up 1:* What caused the Node deprecation warning `Calling client.query() when the client is already executing a query`?
- *Follow-up 2:* How do you cleanly close both `prisma.$disconnect()` and `pgPool.end()` in Jest integration tests?
- **Hint / Talking Points:** Prisma 7 uses driver adapters (`@prisma/adapter-pg`) for smaller serverless bundles and full control over `pg.Pool` timeouts/TLS. Closing both `prisma` and `pgPool` in `afterAll()` prevents Jest open-handle hangs.

**Q56. Which database constraints in `prisma/schema.prisma` enforce business invariants independently of TypeScript code?**
- *Follow-up 1:* Give 4 examples of `@unique` constraints that prevent race conditions.
- *Follow-up 2:* What invariants are enforced in application code rather than SQL `CHECK` constraints, and why?
- **Hint / Talking Points:** DB-enforced: `User.phone`, `RefreshToken.tokenHash`, `WebhookLog.razorpayPaymentId`, `Payout.subOrderId`, `CartItem(cartSessionId,productId,pickupWindowId,pickupDate)`, `Review(subOrderId,productId)`. App-enforced: `available >= 0` (under `FOR UPDATE`), step alignment, and IST pickup cutoffs.

**Q57. Why are `OrderItem` and `OrderStatusHistory` append-only snapshots?**
- *Follow-up 1:* What happens if a seller deletes a product that appeared in a completed order last month?
- *Follow-up 2:* Compare `onDelete: Restrict` vs `onDelete: Cascade` vs `onDelete: SetNull` across Kridha's schema.
- **Hint / Talking Points:** `OrderItem` freezes historical prices (`onDelete: Restrict` + product soft-delete via `deletedAt`), so accounting ledgers never break. `CartItem` cascades on `CartSession` delete, while `WebhookLog.subOrder` uses `SetNull` so audit logs survive cleanup.

**Q58. How does `PlatformConfig` act as a singleton table in PostgreSQL?**
- *Follow-up 1:* What happens if `PlatformConfig` row hasn't been seeded yet in a fresh test DB?
- *Follow-up 2:* How would you safely cache `PlatformConfig` in Redis without serving stale fee percentages?
- **Hint / Talking Points:** `PlatformConfig` uses a fixed `id = 'singleton'` row with schema defaults (`platformFeePercent=2.0`, `advancePercent=5.0`, `minOrderAmountPerSeller=1000`). Services fall back to defaults or upsert the singleton; caching with a 5-min TTL + admin-update invalidation avoids repeated single-row reads.

**Q59. Why does `SellerProfile` use `userId` as its `@id` primary key instead of a separate `cuid()`?**
- *Follow-up 1:* What cardinality does that enforce at the database level?
- *Follow-up 2:* How does that simplify `Product.sellerId` and `SubOrder.sellerId` authorization checks?
- **Hint / Talking Points:** Using `userId` as PK enforces a strict 1:1 `User ↔ SellerProfile` relationship at the DB level and allows routes to compare `product.sellerId === user.userId` directly without an extra join to `SellerProfile`.

**Q60. How do you safely deploy a breaking Prisma schema migration to Supabase with zero downtime on Vercel?**
- *Follow-up 1:* Explain expand-and-contract migrations using an example like adding a required column to `SubOrder`.
- *Follow-up 2:* Why must migrations run via `npx prisma migrate deploy` against `DIRECT_URL` rather than `prisma db push` in production?
- **Hint / Talking Points:** Expand: add nullable column -> deploy code writing both old & new -> backfill rows -> Contract: add `NOT NULL` constraint in a later migration. `migrate deploy` tracks ordered, auditable SQL files in `_prisma_migrations`, whereas `db push` can drop data silently.

### Topic 07: IST Timezone Engine, Pickup Windows & Refund Policy
**Priority:** High · **Primary files:** `src/lib/time.ts, src/lib/refund.ts, src/services/cart.service.ts`

> **Why a CTO asks this:** UTC-vs-IST bugs silently break Indian pickup slots and refund calculations the moment an app deploys from a local Windows machine to UTC Vercel servers.

**Q61. Why did Phase 1 have to rewrite pickup-window time calculations in `src/lib/time.ts`?**
- *Follow-up 1:* Give a concrete example where `new Date().getHours()` works on your laptop in Uttar Pradesh but fails on Vercel.
- *Follow-up 2:* How does `istTimeToUTCDate('04:00', baseDate)` handle the UTC previous-day wrap-around?
- **Hint / Talking Points:** Vercel runs in UTC (`+00:00`), so `new Date().getHours()` is 5.5 hours behind IST—closing evening slots early or accepting expired morning slots. `istTimeToUTCDate` explicitly subtracts `5.5h` (`330 min`) from IST midnight + `HH:MM`, turning `2026-05-25 04:00 IST` into `2026-05-24T22:30:00.000Z`.

**Q62. How does Kridha validate whether a buyer's chosen `pickupDate` is valid for a seller's `PickupWindow`?**
- *Follow-up 1:* What checks run for a same-day booking vs a future-day booking?
- *Follow-up 2:* What happens if a seller edits a pickup window's `daysActive` after a buyer already booked a `CONFIRMED` order?
- **Hint / Talking Points:** Cart & Order services verify `pickupDate >= todayMidnightIST()`, `window.daysActive.includes(istDayOfWeek(pickupDate))`, and for today (`isTodayInIST`), `now <= istTimeToUTCDate(window.endTime, pickupDate)`. Existing SubOrders freeze `pickupDeadline` at checkout so future window edits don't invalidate booked orders.

**Q63. Walk through Kridha's server-side cancellation refund tiers (`src/lib/refund.ts`).**
- *Follow-up 1:* Why is `calcRefundAmount()` shared between client previews and backend cancellation?
- *Follow-up 2:* Why does a seller-initiated cancellation always refund 100% of the advance regardless of hours remaining?
- **Hint / Talking Points:** Buyer cancels `>= 24h` before `pickupDeadline`: 100% refund; `2–24h`: 50%; `< 2h`: 0%. Seller cancels: always 100% because the buyer is not at fault. Server computes the exact refund in `orderService.cancel` (`INV-13`) and ignores any client-supplied amount.

**Q64. How does Kridha handle buyer no-shows when `pickupDeadline` passes without pickup?**
- *Follow-up 1:* How do `noShowPenalty` and `reliabilityDecrement` in `PlatformConfig` affect the buyer?
- *Follow-up 2:* Why is reliability score displayed to both buyers and sellers?
- **Hint / Talking Points:** `GET /api/cron/expire-orders` detects overdue `CONFIRMED` orders past `pickupDeadline`, transitions them to `CANCELLED`, restores stock, increments `noShowCount`, and decrements `reliabilityScore` (default `-15`), discouraging frivolous bookings.

**Q65. How does `DealCountdown` on `/products/[id]` avoid hydration mismatch errors between SSR and the browser?**
- *Follow-up 1:* What happens in React 19 if a component renders `Date.now()` directly during SSR?
- *Follow-up 2:* How do you handle a deal expiring while the buyer already has the PDP open?
- **Hint / Talking Points:** Lazy state initializer `useState(() => Date.now())` + client-side interval updates countdown cleanly; server `cartService.addItem` and `orderService.create` always filter `deals: { where: { status: 'ACTIVE', expiresAt: { gt: now } } }` so expired deals are never granted at checkout.

**Q66. Why does `AddItemToCartSchema` validate `pickupDate >= todayMidnightIST()` in Zod AND again in `cartService`?**
- *Follow-up 1:* Why can't you rely solely on the `<input type='date' min={getLocalTodayIso()} />` HTML attribute?
- *Follow-up 2:* What timezone pitfall exists with `new Date('2026-12-21')` vs local midnight?
- **Hint / Talking Points:** HTML `min` is trivially bypassed via curl/Postman. `new Date('YYYY-MM-DD')` parses as UTC midnight (`05:30 IST`), so comparing against `todayMidnightIST()` ensures same-day IST bookings aren't falsely rejected between `00:00` and `05:30 IST`.

**Q67. How does `istDayOfWeek()` map JavaScript's `getUTCDay()` (0=Sun..6=Sat) to Kridha's ISO weekdays (1=Mon..7=Sun)?**
- *Follow-up 1:* What bug happens if Sunday is stored as `0` in one place and `7` in `PickupWindow.daysActive`?
- *Follow-up 2:* How did you handle that in `_tests_/integration/orders.test.ts`?
- **Hint / Talking Points:** Adding 5.5 hours before `getUTCDay()` gets the IST weekday, then mapping `0 -> 7` aligns with ISO-8601 (`1=Mon..7=Sun`). The integration test selects the next upcoming date whose ISO weekday exists in `pickupWindow.daysActive`.

**Q68. Why are pickup windows created atomically inside `POST /api/auth/register-as-seller` instead of separate follow-up HTTP calls from the browser?**
- *Follow-up 1:* What partial state would exist if step 1 (seller profile) succeeded and step 2 (pickup windows) failed?
- *Follow-up 2:* How many pickup windows are allowed per seller during registration?
- **Hint / Talking Points:** Creating `SellerProfile` and `PickupWindow`s in one Prisma transaction ensures every registered seller has valid pickup slots immediately (min 1, max 5 in UI) and can never end up in a half-configured state.

**Q69. What happens if a buyer adds two items from the same seller with *different* pickup dates or windows?**
- *Follow-up 1:* How does `CartItem`'s composite unique constraint treat two different windows for the same product?
- *Follow-up 2:* How does `orderService.create` compute `pickupDeadline` for a seller's `SubOrder`?
- **Hint / Talking Points:** `@@unique([cartSessionId, productId, pickupWindowId, pickupDate])` treats different slots as separate cart lines; `orderService` groups by seller and derives `pickupDeadline` via `istTimeToUTCDate(window.endTime, pickupDate)`.

**Q70. How would you extend Kridha if it expanded beyond India to a second timezone (e.g., UAE UTC+4)?**
- *Follow-up 1:* Which schema field would you add to `SellerProfile` or `PickupWindow`?
- *Follow-up 2:* Which library would replace fixed `+330 min` offsets if DST timezones were introduced?
- **Hint / Talking Points:** Store an IANA timezone string (`ianaTimezone`, default `'Asia/Kolkata'`) on `SellerProfile` and use `Intl.DateTimeFormat` / Temporal API for DST-safe conversion instead of a fixed `+5:30` offset.

### Topic 08: Next.js 16 App Router, React 19 Purity & Frontend UX
**Priority:** High · **Primary files:** `src/app/**, src/components/**, src/hooks/useAuth.ts`

> **Why a CTO asks this:** Production full-stack engineers own both backend invariants and frontend reliability—React 19 strict rules, caching, responsive UX, and bilingual design.

**Q71. Why did you eliminate `useEffect` data/script loaders on `/pay`, `/health`, `/products`, and `AuthGuard`?**
- *Follow-up 1:* Explain the React 19 ESLint error `react-hooks/set-state-in-effect` you hit on `/pay`.
- *Follow-up 2:* How does the event-driven Razorpay `<Script>` + `ensureRazorpayLoaded()` pattern avoid React StrictMode remount bugs?
- **Hint / Talking Points:** Calling `setState` synchronously inside `useEffect` triggers cascading renders, and removing `<script>` tags in StrictMode cleanup broke `window.Razorpay`. Next.js `<Script strategy='afterInteractive'>` preloads idempotently, and `ensureRazorpayLoaded()` resolves on demand inside the click handler with a 10s timeout.

**Q72. How does TanStack Query manage auth state (`AUTH_QUERY_KEY`) across Navbar, Buyer Dashboard, Seller Dashboard, and AuthGuard?**
- *Follow-up 1:* Why did moving `useAuth()` onto a single canonical query key (`['auth', 'me']`) fix post-login redirect loops?
- *Follow-up 2:* What must happen to `AUTH_QUERY_KEY` on login, signup, seller registration, and logout?
- **Hint / Talking Points:** Previously separate `['user-me']` and `['auth']` caches got out of sync. A single `AUTH_QUERY_KEY` with eager `qc.fetchQuery` on login/seller-upgrade and `qc.setQueryData(AUTH_QUERY_KEY, null)` + `qc.clear()` on logout keeps every component synchronized instantly.

**Q73. Why did you replace `framer-motion` with native Tailwind CSS transitions in Phase 5?**
- *Follow-up 1:* What impact did that have on First Load JS bundle size and mobile low-end Android performance?
- *Follow-up 2:* Where are CSS transitions still used to keep the UI feeling snappy?
- **Hint / Talking Points:** Removing `framer-motion` cut tens of kilobytes of runtime JS from every client route and eliminated hydration overhead on budget Indian smartphones, while lightweight Tailwind `transition-colors`, `animate-pulse`, and `animate-fade-up` preserve crisp visual feedback.

**Q74. Walk through the e-commerce homepage redesign (Phase 17) and why it improves conversion over the original SaaS-style landing page.**
- *Follow-up 1:* How does the homepage stay fast while loading live deals and nearby products?
- *Follow-up 2:* Why move `EngineeringSpotlight` below the live product shelves instead of removing it?
- **Hint / Talking Points:** Buyers immediately see grocery photography, an inline search bar, trending chips, a 10-category shelf, Today's Hot Deals, and Popular Nearby Goods with `<ShelfSkeleton/>` placeholders (non-blocking RSC shell + TanStack Query). CTOs scrolling down still see the full architecture showcase and `/engineering` CTA.

**Q75. How did you solve mobile catalog usability on smartphones without losing multi-category desktop power?**
- *Follow-up 1:* Compare the `< sm` segmented bar (`Sort | Category toggle | Filter drawer`) vs `sm+` inline controls.
- *Follow-up 2:* Why persist all catalog filters in URL `searchParams` instead of React `useState`?
- **Hint / Talking Points:** On phones, stacking search + sort + filter + 10 category chips consumed half the viewport. Collapsing them into an Amazon/Flipkart-style 3-way segmented bar keeps products above the fold. URL `searchParams` make filtered views shareable, bookmarkable, and back-button safe.

**Q76. Why did you restructure the Product Detail Page (`/products/[id]`) grid order on mobile devices?**
- *Follow-up 1:* Explain CSS `order-1 / order-2 / order-3` + `lg:col-start-6 lg:row-span-2`.
- *Follow-up 2:* How did you prevent the wholesale subtotal card from looking awkwardly left-aligned on narrow phones?
- **Hint / Talking Points:** Standard mobile e-commerce places **Image → Buy Box (Title, Price, Tiers, Add to Cart) → Specs & Seller → Reviews**, whereas desktop shows Gallery+Specs on the left and Buy Box on the right. Full-width flex key-value rows keep mobile pricing balanced edge-to-edge.

**Q77. Why did you keep `/seller-registration` in the distraction-free `(auth)` layout (`max-w-4xl`) without the Buyer Dashboard sidebar?**
- *Follow-up 1:* How did `AuthMainWrapper` widen `/seller-registration` to `4xl` without widening `/login` and `/signup`?
- *Follow-up 2:* Why is showing inline character limits (`PAN: 10 chars`, `IFSC: 11 chars`) better than relying only on post-submit Zod errors?
- **Hint / Talking Points:** Multi-step KYC/bank wizards (Amazon/Shopify pattern) perform best distraction-free with 2-column desktop layouts so users see fields without excessive scrolling. `AuthMainWrapper` checks `pathname.startsWith('/seller-registration')`. Inline hints prevent validation frustration before submit.

**Q78. How did you fix the desktop sidebar width overflow in `(account)/profile/layout.tsx` and `(account)/seller/layout.tsx`?**
- *Follow-up 1:* What other two navigation UX bugs were caught during the mobile audit of those layouts?
- *Follow-up 2:* Why switch nav labels to `My Account`, `Buying`, `Selling`, and `Overview` while keeping existing URLs unchanged?
- **Hint / Talking Points:** Moving `<LanguageToggle/>` beside `<ThemeToggle/>` on the logo row gave `<RoleToggle fullWidth/>` its own clean 2-column row inside `w-64`. We also wired the dead mobile Bell button to `/notifications` and auto-closed the mobile 'More' sheet on click. Keeping URLs intact avoided breaking routes/tests.

**Q79. How does Kridha support conversational bilingual Hindi (`hi`) and English (`en`) without flashing wrong languages?**
- *Follow-up 1:* Why is `kridha_lang` intentionally NOT `HttpOnly`?
- *Follow-up 2:* Why prefer everyday UP Hindi (`सामान`, `किलो`, `पेमेंट`, `रिव्यू`) over formal textbook Hindi (`उत्पाद`, `किग्रा`, `समीक्षाएं`)?
- **Hint / Talking Points:** `next-intl` and Zustand (`useLangStore`) read `kridha_lang` directly on client/server sync (`router.refresh()`). Everyday Hindi matches how kirana owners in Gorakhpur actually speak, improving comprehension and trust.

**Q80. Why did `/cart` initially lose the Navbar when navigating back from `/checkout`?**
- *Follow-up 1:* How did unifying `(protected)/layout.tsx` and redirecting `/cart -> /profile/cart` fix it?
- *Follow-up 2:* Why add all 6 shortcut redirect pages (`/admin`, `/profile`, `/seller`, `/orders`, `/saved`, `/deals`)?
- **Hint / Talking Points:** `(protected)/layout.tsx` originally returned bare `children` without `<Navbar/>` or `<Footer/>`, and `(protected)/cart/page.tsx` duplicated `profile/cart`. Wrapping `(protected)` with `<AuthGuard>` + `<Navbar/>` + `<Footer/>` and redirecting intuitive shortcut URLs eliminates dead ends and 404s.

### Topic 09: Serverless Observability, OpenTelemetry & Grafana → IMS Alerting
**Priority:** High · **Primary files:** `src/instrumentation.ts, src/lib/logger.ts, src/lib/metrics.ts, src/app/health/page.tsx`

> **Why a CTO asks this:** Kridha is explicitly designed to act as a live production alert source feeding Grafana Cloud and your external Incident Management System (IMS).

**Q81. Why did you replace Sentry with `@vercel/otel`, Pino JSON logs, and Prometheus `/api/metrics`?**
- *Follow-up 1:* How does `withLogger()` correlate Pino log lines with OpenTelemetry distributed traces?
- *Follow-up 2:* What fields appear in every structured API request log?
- **Hint / Talking Points:** OTel + Prometheus align natively with Grafana Cloud Free Tier ($0/mo) and PromQL alerting into IMS. `withLogger()` reads `trace.getActiveSpan()?.spanContext()` to inject `traceId` and `spanId` alongside `requestId`, `action`, `method`, `path`, `status`, and `ms`.

**Q82. Why do in-memory Prometheus counters (`/api/metrics`) lose accuracy on Vercel Serverless, and how does Kridha solve this?**
- *Follow-up 1:* What role does Next.js `after()` play in OTLP metric pushing?
- *Follow-up 2:* What happens if the Grafana Cloud OTLP endpoint is slow or temporarily unreachable?
- **Hint / Talking Points:** Each ephemeral Vercel lambda has isolated memory that resets on cold starts, so pull-scraping `/api/metrics` misses short-lived invocations. Pushing OTLP delta metrics inside Next.js `after()` flushes asynchronously after the HTTP response is sent, with bounded timeout so user latency is unaffected.

**Q83. Walk through the planned Phase 18 alert pipeline: Kridha (Vercel) → Grafana Cloud → IMS (AWS Backend).**
- *Follow-up 1:* Which three Kridha services will generate alerts, and what PromQL rules make sense for each?
- *Follow-up 2:* How does IMS authenticate and deduplicate incoming alerts from Grafana?
- **Hint / Talking Points:** 1) Payment Service: spike in `kridha_payments_errors_total` (Razorpay 5xx/signature failures); 2) Database Service: Prisma/PG errors or `/api/health` 503; 3) Redis Service: sustained fail-open rate-limit/cache errors. Grafana webhook sends signed payloads to IMS, which verifies HMAC, deduplicates by fingerprint, tracks SLAs, and runs AI triage.

**Q84. How does `GET /api/health` differentiate between `ok` (200), `degraded` (200), and `down` (503)?**
- *Follow-up 1:* Why return HTTP `200` (not `503`) when PostgreSQL is healthy and only Redis is down?
- *Follow-up 2:* How does `/health` render live telemetry without any `useEffect`?
- **Hint / Talking Points:** Because Kridha fails open on Redis, the marketplace still serves orders when only Redis is down (`status: 'degraded', 200`); if PostgreSQL is down, core commerce cannot run (`status: 'down', 503`). `/health` uses TanStack Query `refetchInterval: 10_000` with SVG telemetry visuals and RTT measurement.

**Q85. Why are Grafana Cloud Free Tier, OpenTelemetry, and Vercel Hobby genuinely $0/month for this portfolio setup?**
- *Follow-up 1:* What are the concrete free-tier limits to keep in mind (Prometheus series, trace volume, Vercel Cron)?
- *Follow-up 2:* How do you prevent high-cardinality label explosions in Prometheus/OTLP metrics?
- **Hint / Talking Points:** Grafana Free includes 10k active Prometheus series, 50 GB traces/logs, and Grafana Alerting with hard caps (no surprise bills). Avoid putting unbounded IDs (`userId`, `orderId`, `productId`) as metric labels—only use bounded enums (`route_group`, `status_class`, `event_type`, `layer`).

**Q86. How would you diagnose a sudden spike in `POST /api/cart/checkout` p95 latency from 250ms to 4,000ms?**
- *Follow-up 1:* Which traces and logs separate Supabase pool wait vs slow PostGIS query vs Razorpay API latency?
- *Follow-up 2:* What is the first quick mitigation if Razorpay's API is timing out?
- **Hint / Talking Points:** Inspect OTel spans for `prisma.$transaction` vs `razorpay.orders.create`: long `orders.create` points to Razorpay (add strict request timeout so lambdas don't pile up); long DB spans point to `FOR UPDATE` contention or `pg.Pool` saturation (`max: 3`).

**Q87. Why should `GET /api/metrics` be protected or rate-limited before broad public exposure?**
- *Follow-up 1:* What operational information could an attacker infer from an unprotected `/api/metrics` endpoint?
- *Follow-up 2:* How would you secure `/api/metrics` if external Prometheus scrapes it?
- **Hint / Talking Points:** Public metrics reveal order volume, error spikes, and rate-limit trip points. In production, either disable public scraping once OTLP push to Grafana Cloud is active, or gate `/api/metrics` with `Authorization: Bearer <METRICS_SECRET>` using `safeEqual`.

**Q88. How do you verify OTLP trace and metric delivery locally before deploying to Vercel?**
- *Follow-up 1:* What local tool (e.g., Grafana LGTM Docker image or OTel Collector) can receive OTLP on `localhost:4318`?
- *Follow-up 2:* How do you confirm Next.js `after()` actually completed before the lambda froze?
- **Hint / Talking Points:** Run `grafana/otel-lgtm` locally or point `OTEL_EXPORTER_OTLP_ENDPOINT` at Grafana Cloud's test stack, trigger a checkout + simulated error, and verify spans/metrics appear within 15–30s with matching `traceId` in Pino logs.

**Q89. What alert fatigue traps should you avoid when wiring Grafana alerts into IMS?**
- *Follow-up 1:* Why alert on sustained error rate (`rate(...[5m]) > threshold` for `2m`) instead of a single failed request?
- *Follow-up 2:* How should severity (`P0`–`P3`) map between Kridha failures and IMS incidents?
- **Hint / Talking Points:** Single transient network blips create noisy alerts. Use burn-rate or 5-minute window thresholds: DB down / checkout 5xx spike → `P0`; Razorpay webhook/verify error spike → `P1`; Redis fail-open degradation → `P2`.

**Q90. How does Kridha's Pino logger handle Windows local dev pretty-printing vs Vercel production JSON?**
- *Follow-up 1:* Why must production logs always be single-line JSON?
- *Follow-up 2:* Where does `requestId` originate on every logged API request?
- **Hint / Talking Points:** Vercel and log aggregators parse structured single-line JSON for indexing/filtering by `traceId`, `action`, and `status`. `withLogger()` generates a UUID `requestId` per request (or honors incoming `x-request-id`) and emits one structured summary log on completion.

### Topic 10: Testing Strategy, Load Testing & Production Operations
**Priority:** High · **Primary files:** `_tests_/**, jest.config.ts, package.json`

> **Why a CTO asks this:** A portfolio project stands out to hiring managers when every core claim is backed by reproducible unit, integration, security, and load tests.

**Q91. Explain Kridha's 3-project Jest architecture (`unit`, `integration`, `security`) in `jest.config.ts`.**
- *Follow-up 1:* Why separate `npm run test:unit` from `npm test`?
- *Follow-up 2:* What do each of the 7 test suites (81 total tests) verify?
- **Hint / Talking Points:** `unit` (60 tests across pricing, state-machine, payments, metrics, security/AES/IST) runs offline in ~2s for fast CI/pre-commit feedback. `integration` (4 live Supertest DB concurrency/webhook/auth/PostGIS tests) and `security` (17 live RBAC/401/403 tests) run against a live server + Postgres.

**Q92. Walk through what broke in `_tests_/integration/orders.test.ts` and `_tests_/security/access-control.test.ts` before Phase 12, and how you fixed them.**
- *Follow-up 1:* Why did the integration test need `import 'dotenv/config'` and self-contained temporary product creation/cleanup?
- *Follow-up 2:* Why did `access-control.test.ts` fail when passing raw comma-joined `set-cookie` headers?
- **Hint / Talking Points:** Missing `dotenv/config` caused HMAC secret and DB URL mismatches; raw `set-cookie` included attributes (`Path=/; HttpOnly`) instead of cleanly extracted `kridha_access=<token>` via `getSetCookie()`. Self-contained temp products + `afterAll` cleanup make integration tests repeatable without manual DB prep.

**Q93. Why did `_tests_/unit/security-and-time.test.ts` print a red `ERROR: Failed to decrypt sensitive field` stack trace even while passing?**
- *Follow-up 1:* How did you silence the expected log without weakening the test?
- *Follow-up 2:* Why is asserting `expect(errSpy).toHaveBeenCalledTimes(1)` better than suppressing logs globally?
- **Hint / Talking Points:** The negative test intentionally tampered with an AES-GCM auth tag to verify `decryptField()` returns `null`. Spying on `logger.error` with `mockImplementation` keeps test stdout clean AND proves the security alert actually fired.

**Q94. Walk through Kridha's 5 k6 load-test scripts in `_tests_/load/`.**
- *Follow-up 1:* What does `03_race_condition.js` test vs `04_webhook_idempotency.js`?
- *Follow-up 2:* Why should you never run k6 load tests against Supabase Free Tier with `LOAD_TEST_MODE` disabled?
- **Hint / Talking Points:** `01_percentiles` measures p50/p95/p99 latency; `02_throughput` tests req/s; `03_race_condition` hammers checkout on limited stock; `04_webhook_idempotency` sends concurrent duplicate signed webhooks; `05_concurrency` stresses mixed user flows. `LOAD_TEST_MODE=true` (local dev only) avoids hitting Razorpay sandbox rate limits during load runs.

**Q95. How does Kridha structure its local Docker Compose environment vs production Vercel + Supabase + Upstash?**
- *Follow-up 1:* Which environment variables change between local dev and Vercel production?
- *Follow-up 2:* What happens if `NEXT_PUBLIC_RAZORPAY_KEY_ID` is missing during `npm run build`?
- **Hint / Talking Points:** Local uses Docker PostGIS (`localhost:5432`) + Docker Redis (`localhost:6379`); prod uses Supabase pooler (`6543`) + `DIRECT_URL` (`5432`) + Upstash REST. `NEXT_PUBLIC_*` vars are inlined at build time by Next.js, so they must be set in Vercel Project Settings before deployment.

**Q96. Explain how you would safely reorganize Kridha's `src/` into `src/server/`, `src/client/`, and `src/shared/` without breaking Next.js 16.**
- *Follow-up 1:* Which files and folders are framework-locked and MUST stay at their exact paths?
- *Follow-up 2:* How do you guarantee zero broken `@/*` imports across 150+ files?
- **Hint / Talking Points:** `src/app/**`, `src/proxy.ts`, `src/instrumentation.ts`, `prisma/`, and `public/` are framework-locked. Domain repos/services/server-libs move to `src/server/`, UI components/hooks/stores to `src/client/`, and Zod/types/pricing to `src/shared/` using VS Code's TS import updater followed by `npx tsc --noEmit && npm run build`.

**Q97. What happens during `npm run build` (`prisma generate && next build`) and why does it catch issues `npm run dev` misses?**
- *Follow-up 1:* Give two bugs `next build` catches that `next dev` ignores.
- *Follow-up 2:* Why run `npx tsc --noEmit && npm run lint && npm run test:unit && npm run build` as one gate before every commit?
- **Hint / Talking Points:** `next dev` compiles routes lazily on first visit and skips static page generation checks (e.g., missing `<Suspense>` around `useSearchParams()`, unused-var/React 19 compiler rules, server/client boundary leaks). Running all four guarantees every commit is deployable.

**Q98. If you deploy Kridha to Vercel tonight, walk through your exact production pre-flight checklist.**
- *Follow-up 1:* Which Vercel Hobby limitations affect Kridha and how have you already mitigated them?
- *Follow-up 2:* How will you verify the deployed production app end-to-end without spending real money?
- **Hint / Talking Points:** Checklist: set all env vars (no `LOAD_TEST_MODE`), run `prisma migrate deploy` + `seed` + `create-admin` on Supabase, configure Razorpay Test Mode webhook URL pointing to `https://<domain>/api/webhooks/razorpay`, verify `/health` shows DB+Redis green, complete one Test Mode UPI/card checkout + OTP handoff.

**Q99. What is the single highest-risk area in Kridha's current codebase if it went live with 5,000 real kirana stores tomorrow?**
- *Follow-up 1:* How would you prioritize hardening it in the first 2 weeks?
- *Follow-up 2:* What monitoring metric would alert you before buyers noticed?
- **Hint / Talking Points:** 1) 4-digit PIN brute-force resilience during a Redis fail-open outage (add DB-backed failed-attempt lockout on `User` like `AdminUser` already has); 2) Single-SKU hot-row `FOR UPDATE` contention; 3) Replacing test-mode Payout ledger with idempotent RazorpayX transfers + automated reconciliation.

**Q100. Pick one end-to-end bug you debugged in Kridha and trace it from symptoms in terminal logs to root cause and fix.**
- *Follow-up 1:* How did you verify the fix didn't introduce a regression elsewhere?
- *Follow-up 2:* What architectural lesson from that bug will you carry into future systems?
- **Hint / Talking Points:** Great real examples from this repo: (a) `POST /api/cart 400` from Tier 2 `201 kg` violating `unitIncrement=10` (fixed in seed + PDP `snapToValidStep` + cart stepper); (b) `/profile/cart` redirecting to `/login` while `/` showed Logout due to `/api/auth`-scoped `kridha_refresh` (fixed via `kridha_has_session=1` + `AuthPage` guard); (c) `/admin/login` returning 401 JSON by falling through `proxy.ts`.

## 4. Highest-Risk Areas to Defend Honestly

| Area | Current Implementation | Honest Trade-Off & Next Production Hardening |
| --- | --- | --- |
| **4-Digit PIN + Fail-Open Redis** | Argon2id + 3-layer Redis rate limits (`accountLimiter` per phone). | If Redis is down, `accountLimiter` fails open. Next step: add DB-backed failed-attempt lockout on `User` (matching `AdminUser`). |
| **Hot-SKU `FOR UPDATE` Lock** | Sorted `SELECT ... FOR UPDATE` guarantees zero oversells and zero deadlocks. | Serializes checkouts on one hot SKU under extreme flash-sale traffic. Next step: optimistic `UPDATE ... WHERE available >= qty` or queue sharding if measured p95 spikes. |
| **Test-Mode Payouts & Refunds** | Recorded atomically in `Payout` and `Refund` PostgreSQL ledgers. | Live RazorpayX fund transfers and automated Razorpay `.refund()` calls are intentionally deferred on developer test accounts. |
| **In-Memory Prometheus Counters** | Exposed at `GET /api/metrics` + OTLP cumulative push via `after()` + rolling Redis telemetry. | Serverless cold starts reset process-local counters; mitigated by Grafana Cloud Mimir ingestion and AWS EventBridge + Lambda (`kridha-ims-monitor`) polling `/api/internal/health` into IMS. |
| **Single-IP k6 Production Load Tests** | Verified up to 150 VUs (28,814 reqs, 174 req/s, `0%` `5xx`, `bom1` p95 `126–166 ms`). | `98.1%` `429` shedding from one IP protected PostgreSQL; true DB pooler/lock ceilings should be benchmarked on an isolated staging DB rather than disabling prod rate limits. |
| **Vercel Hobby Daily Cron Limit** | `expire-orders` and `transfer-advances` secured by `CRON_SECRET`. | Mitigated 15m hold expiry via lazy `releaseExpiredHoldsForProduct()` inside checkout; external free scheduler can ping `expire-orders` every 15m if desired. |

## 5. Recommended Interview Preparation Order

1. **Topics 01 & 02 (Checkout Concurrency & Razorpay Two-Phase Payments):** Highest signal for backend/full-stack roles—draw the sorted `FOR UPDATE` + `P2002` webhook sequence from memory.
2. **Topics 03 & 04 (Dual-Surface Auth, Refresh Rotation & AES-256-GCM Encryption):** Practice explaining why `kridha_refresh` is path-scoped to `/api/auth`, why `kridha_has_session` exists, and how Admin isolation works.
3. **Topics 05 & 06 (PostGIS Spatial Search & Supabase Pooler Math):** Know `ST_DWithin` + GiST + `pg_trgm` + `max: 3` per Vercel lambda.
4. **Topics 07 & 08 (IST Time Engine & React 19 / TanStack Query UX):** Be ready to walk through a real bug you debugged from logs (`201 kg` tier mismatch, `/admin/login` proxy fallthrough, `/pay` StrictMode).
5. **Topics 09 & 10 (Serverless OTel → Grafana → IMS & Testing/k6):** Connect Kridha directly to your IMS project as a cohesive production ecosystem.
