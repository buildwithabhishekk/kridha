# Kridha — Hyperlocal B2B + B2C Wholesale Self-Pickup Marketplace

- **Repository:** https://github.com/buildwithabhishekk/kridha
- **Production URL:** https://kridha-marketplace.vercel.app

**Status:** Finalized — synchronized with Phase 17 implementation

**Scope:** Full-Stack MVP (Web + API + Admin Panel)

**Audience:** Engineering / Portfolio / CTO Review (`@buildwithabhishekK`)

**Last updated on:** December 2026

---

## 1. Problem

Small kirana store owners, local caterers, and household bulk buyers in tier-2 and tier-3 Indian cities lack a transparent digital way to compare wholesale rates across nearby local mills, mandis, and distributors. Sourcing staples (basmati rice, mustard oil, atta, pulses, spices, produce) still depends on ad-hoc phone calls, stale WhatsApp messages, and blind trips across town.

Meanwhile, local wholesalers hesitate to reserve bulk inventory without financial commitment due to high no-show rates, while buyers refuse to prepay ₹5,000–₹50,000 online without physically inspecting grain or oil quality first. Adding last-mile delivery fleets makes low-margin wholesale staples economically unviable.

Kridha bridges this gap with a **hyperlocal self-pickup marketplace**: buyers discover nearby verified suppliers (1–50 km), compare tiered bulk rates and live percentage deals, reserve stock with a small 5% online advance (₹100–₹500 per seller), inspect goods physically at the store during an IST pickup window, settle the remaining balance digitally, and finalize handoff with a 4-digit OTP.

---

## 2. Target Users

1. **Buyer (`BUYER`):** Kirana shopkeepers, caterers, and household bulk buyers browsing nearby suppliers, placing multi-seller pickup orders, inspecting goods at the store, and rating completed pickups.
2. **Seller (`SELLER`):** Verified local wholesalers, mills, and kirana distributors (upgraded from an existing Buyer account) managing catalog inventory, tiered bulk pricing, time-limited deals, IST pickup windows, order fulfillment, and payout ledgers.
3. **Admin (`REVIEWER` / `SUPER_ADMIN`):** Platform operators on an isolated admin surface reviewing seller KYC/bank documents, verifying/rejecting/suspending stores, managing admin roles, and auditing governance logs.

---

## 3. Goals

1. Enable sub-second hyperlocal product discovery within 1–50 km using PostgreSQL PostGIS (`ST_DWithin`) and bilingual `pg_trgm` fuzzy search.
2. Provide transparent wholesale bulk price tiers (`minQty`–`maxQty`) aligned strictly to product ordering steps (`unitIncrement`) plus live percentage deals.
3. Support multi-seller shopping carts that automatically split into independent per-seller `SubOrder`s while charging a single combined Razorpay advance payment.
4. Guarantee zero overselling and zero checkout deadlocks under concurrent buyer traffic using sorted PostgreSQL `SELECT ... FOR UPDATE` row locks.
5. Protect both buyers and sellers through a two-phase payment model: capped 5% online advance (₹100–₹500 per seller) followed by on-site physical inspection and remaining balance payment via Razorpay Payment Link.
6. Prevent fraudulent order completion with a CSPRNG 4-digit delivery OTP visible only to the buyer and atomically cleared on seller verification (`INV-06`).
7. Enforce transparent platform economics from singleton `PlatformConfig` (₹1,000 per-seller minimum, 2% clamped platform fee ₹10–₹500 included in total, IST cancellation refund tiers).
8. Protect unpaid `PENDING` reservations with automatic 15-minute expiry (both lazy on checkout and scheduled cron sweep).
9. Authenticate users frictionlessly via 10-digit phone + 4-digit Argon2id PIN with atomic rotating refresh tokens, reuse detection, and seamless 7-day sessions.
10. Isolate platform administration completely (`AdminUser`, bcrypt-12, `ADMIN_JWT_SECRET`, `kridha_admin` cookie, `REVIEWER` vs `SUPER_ADMIN` RBAC, immutable `AdminAuditLog`).
11. Encrypt seller KYC and bank fields (`panNumber`, `gstNumber`, `accountNumber`) at rest with AES-256-GCM and mask them in non-super-admin responses.
12. Deliver a fast, mobile-first, theme-aware (Light & Dark), conversational Hindi + English storefront and dashboard experience on Vercel Serverless ($0/month free tier).
13. Expose production-grade observability (trace-correlated Pino JSON logs, Prometheus `/api/metrics`, `@vercel/otel` OTLP push, `/health` dashboard) ready to alert into an external Incident Management System (IMS).

---

## 4. Non-goals

- Last-mile logistics, delivery fleets, or live rider GPS tracking (self-pickup only).
- Credit underwriting, BNPL lending, or seller working-capital loans.
- Real-time buyer–seller chat or WebSocket messaging.
- Multi-warehouse inventory allocation for a single seller.
- Automated GST invoicing / e-way bill filing.
- Live RazorpayX automated bank transfers in MVP (payout ledger is recorded and settled in test mode).
- Paid SMS gateways on every login (PIN auth + in-app notifications keep operating cost at $0).

---

## 5. User Stories

### Buyer

- As a Buyer, I can search and filter nearby wholesale goods by distance (5–50 km), multiple categories, price range, brand status, and active deals without logging in.
- As a Buyer, I can see bulk price slabs, live deal discounts, estimated 5% booking advance, and 2% platform fee before adding items to my cart.
- As a Buyer, I can choose a valid pickup date and IST store pickup window and combine items from multiple nearby sellers into one checkout.
- As a Buyer, I can pay a small capped advance online via Razorpay Checkout to lock stock, inspect goods at the store, pay the remaining balance via Razorpay Payment Link, and confirm pickup with my 4-digit OTP.
- As a Buyer, I can cancel an order before pickup and receive an automated IST-tier refund calculation, and leave a verified 1–5 star review after completion.
- As a Buyer, I can upgrade my existing account to become a Seller and switch seamlessly between Buying and Selling modes.

### Seller

- As a Seller, I can register my store with India Post PIN code auto-fill, PAN/GST/bank details, and custom IST pickup windows.
- As a Seller, once verified by an Admin, I can create, edit, and soft-delete products with Cloudinary photos, bulk price tiers, and limited-time percentage deals.
- As a Seller, I can track incoming orders, issue Razorpay Payment Links for the remaining balance when the buyer arrives at the counter, and verify the buyer's 4-digit OTP to complete the order and queue my net payout.
- As a Seller, I can view my verified customer reviews, reliability score, and payout ledger (`PENDING` / `PROCESSING` / `PAID`).

### Admin

- As a Reviewer Admin, I can inspect pending seller applications with masked KYC/bank numbers and approve or reject them with an audit note.
- As a Super Admin, I can inspect full decrypted KYC details, suspend non-compliant sellers, create new Reviewer or Super Admin accounts, and filter the immutable `AdminAuditLog`.

---

## 6. Functional Requirements

| ID | Requirement | Description |
| --- | --- | --- |
| FR-001 | Phone + PIN Auth | 10-digit phone + 4-digit Argon2id PIN signup, login, refresh rotation, logout, logout-all, and OTP PIN reset. |
| FR-002 | Seamless Session Refresh | Expired 15m `kridha_access` cookie silently refreshes via `POST /api/auth/refresh` using path-scoped `kridha_refresh` + `kridha_has_session` flag. |
| FR-003 | Buyer-to-Seller Upgrade | Authenticated Buyers upgrade to `[BUYER, SELLER]` via `POST /api/auth/register-as-seller` with store, KYC, bank, and pickup windows. |
| FR-004 | PIN Code Lookup | `GET /api/pincode?pincode=XXXXXX` auto-fills Indian city and state with timeout fallback to manual entry. |
| FR-005 | PostGIS Discovery | `GET /api/products` filters active products of verified sellers within `radius` (1–50 km) using GiST `ST_DWithin` and returns `distance_km`. |
| FR-006 | Bilingual Fuzzy Search | `q` parameter searches `nameEn` and `nameHi` via PostgreSQL `pg_trgm` similarity & substring matching. |
| FR-007 | Multi-Category & Deal Filters | URL-persisted multi-category (`category=GRAINS,OIL`), price bounds, `isBranded`, `dealActive`, and sorting (`distance`, `price_asc`, `price_desc`). |
| FR-008 | Wholesale Price Tiers | Products define ordered `PriceTier` slabs; `calcUnitPrice()` selects the highest tier where `minQty <= quantity`. |
| FR-009 | Percentage Deals | Sellers attach time-bound `Deal` (`1–100%`, future `expiresAt`); `applyDeal()` applies discount on top of tier price without double-discounting. |
| FR-010 | Public Storefronts | `GET /api/sellers/[id]` and `/sellers/[id]` expose safe verified store info, photos, pickup windows, active products, and reviews (zero PII). |
| FR-011 | Step-Aligned Cart | `POST /api/cart` and `PATCH /api/cart/[itemId]` validate `minOrderQuantity`, `maxOrderQuantity`, `unitIncrement`, seller self-purchase block, and IST pickup window availability. |
| FR-012 | Saved Lists | Buyers bookmark products as `FAVOURITE` or `SAVED_FOR_LATER` (`POST /api/saved`, `GET /api/saved`, `DELETE /api/saved/[id]`). |
| FR-013 | Multi-Seller Checkout | `POST /api/cart/checkout` splits cart items by seller into 1 `Order` + N `SubOrder`s under sorted `FOR UPDATE` locks and creates one combined Razorpay advance order. |
| FR-014 | Per-Seller Minimum & Fees | Checkout enforces `PlatformConfig.minOrderAmountPerSeller` (₹1,000), computes 2% platform fee (`₹10–₹500`) and 5% advance (`₹100–₹500`) per seller. |
| FR-015 | Razorpay Failure Rollback | If `rz.orders.create()` fails, stock is atomically incremented back, SubOrders are marked `CANCELLED`, and the buyer's cart remains intact. |
| FR-016 | Checkout Signature Verify | `POST /api/payments/verify` verifies `HMAC_SHA256(orderId + "|" + paymentId, RAZORPAY_KEY_SECRET)` in constant time and confirms `SubOrder`s. |
| FR-017 | Idempotent Webhooks | `POST /api/webhooks/razorpay` verifies raw-body HMAC signature and deduplicates via `WebhookLog` `@unique` (`P2002`) across 8 Razorpay event types. |
| FR-018 | Remaining Payment Link | `POST /api/orders/[id]/request-payment` creates a Razorpay Payment Link for `remainingAmount` and moves `CONFIRMED → AWAITING_PAYMENT`. |
| FR-019 | Expired Link Recovery | `payment_link.expired` webhook transitions `AWAITING_PAYMENT → CONFIRMED` and clears link metadata so the seller can generate a fresh link. |
| FR-020 | Atomic OTP Handoff | `payment_link.paid` generates a CSPRNG 4-digit OTP; `POST /api/orders/[id]/verify-otp` locks the row, verifies (≤5 tries), clears `deliveryOtp`, marks `COMPLETED`, and creates `Payout(PENDING)`. |
| FR-021 | Cancellation & IST Refunds | `PATCH /api/orders/[id]/cancel` atomically restores stock and records a server-calculated `Refund` (unpaid `PENDING` = ₹0; `CONFIRMED` buyer cancel: 24h+ 100%, 2–24h 50%, <2h 0%; seller cancel: 100%). |
| FR-022 | Hold & No-Show Expiry | Lazy expiry + `GET /api/cron/expire-orders` releases 15m unpaid holds and handles missed pickup windows with buyer reliability penalties. |
| FR-023 | Seller Payout Ledger | `GET /api/sellers/payouts` and `/seller/payouts` show total net earnings, pending/processing/paid breakdowns, and per-order gross/fee/net rows. |
| FR-024 | Verified Buyer Reviews | Buyers submit 1–5 star reviews only for their own `COMPLETED` SubOrders (`(subOrderId, productId)` unique), updating seller ratings. |
| FR-025 | Signed Cloudinary Uploads | `POST /api/upload/sign` issues folder-scoped signatures; `DELETE /api/upload/destroy` verifies asset ownership before destroying. |
| FR-026 | Isolated Admin Panel | `/admin/login`, `/admin/sellers`, `/admin/sellers/[userId]`, `/admin/audit`, and `/admin/admins` operate strictly under `kridha_admin` JWT and `AdminAuditLog`. |
| FR-027 | Bilingual E-Commerce Home | Homepage features full-bleed grocery photography, inline search, trending chips, 10-category shelf, live Today's Deals, and Popular Nearby Goods without DB migrations. |
| FR-028 | Live Health & Metrics | `GET /api/health`, `/health` UI (live latency + PostgreSQL/Redis/Runtime cards), and `GET /api/metrics` (Prometheus format + OTLP push). |

---

## 7. Business Rules

### Core Marketplace & Pricing Rules

| ID | Rule | Applies to | Enforcement | Failure Behavior |
| --- | --- | --- | --- | --- |
| BR-001 | Each seller order must meet `PlatformConfig.minOrderAmountPerSeller` (₹1,000). | Checkout | Server `orderService.create` + Cart/Checkout UI | `400 BELOW_MINIMUM_ORDER` |
| BR-002 | Unit price is always computed server-side from `PriceTier` + active `Deal`; client prices are ignored. | Cart / Order | `calcUnitPrice()` + `applyDeal()` | Server recalculates authoritatively |
| BR-003 | Order quantities must satisfy `minOrderQuantity <= qty <= maxOrderQuantity` and `(qty - minOrderQuantity) % unitIncrement === 0`. | Cart / Order | `validateQuantityBounds()` + PDP `snapToValidStep()` | `400 INVALID_QUANTITY` |
| BR-004 | Platform fee is 2% of seller subtotal clamped to `[₹10, ₹500]` per seller, included in buyer total and deducted from seller payout. | Order / Payout | `orderService.create` (`PlatformConfig`) | Stored on `Order.platformFee` and `SubOrder.platformFee` |
| BR-005 | Online booking advance is 5% of seller subtotal clamped to `[₹100, ₹500]` per seller. | Order / Payment | `orderService.create` (`PlatformConfig`) | Single combined Razorpay advance order |
| BR-006 | A seller cannot add to cart or purchase their own products. | Cart / Order | `product.sellerId === userId` check | `403 FORBIDDEN` |
| BR-007 | Only sellers with `profileStatus === "VERIFIED"` can create products or appear on public storefronts. | Seller / Product | `POST /api/products/mine` + `GET /api/sellers/[id]` | `403 SELLER_NOT_VERIFIED` / `404` |

### Inventory, Concurrency & Expiry Rules

| ID | Rule | Applies to | Enforcement | Failure Behavior |
| --- | --- | --- | --- | --- |
| BR-008 | `Product.available` must never become negative (`INV-01`). | Order | Sorted `SELECT ... FOR UPDATE` row locks | `409 INSUFFICIENT_STOCK` |
| BR-009 | Unpaid `PENDING` orders hold inventory for 15 minutes before lazy or cron release restores stock. | Order / Cron | `releaseExpiredHoldsForProduct()` + `expire-orders` cron | Transition to `CANCELLED`, stock incremented |
| BR-010 | Cart sessions expire after 30 minutes of inactivity (sliding TTL refreshed on add). | Cart | `CartSession.expiresAt` | Fresh empty session created |
| BR-011 | Same-day pickup bookings are permitted only if current IST time is strictly before the pickup window's `endTime` and the IST weekday is in `daysActive`. | Cart / Order | `istTimeToUTCDate()`, `istDayOfWeek()` | `400 WINDOW_UNAVAILABLE` / `INVALID_PICKUP_DATE` |

### Payment, Refund & OTP Rules

| ID | Rule | Applies to | Enforcement | Failure Behavior |
| --- | --- | --- | --- | --- |
| BR-012 | Every Razorpay webhook is deduplicated atomically via `WebhookLog.razorpayPaymentId` `@unique` (`INV-03`). | Webhook | Prisma `P2002` catch | `200 { received: true }` (no duplicate side effects) |
| BR-013 | All verified/ignored Razorpay webhooks return HTTP `200` so Razorpay never enters retry storms. | Webhook | Route handler catch | Logged + `200` |
| BR-014 | `deliveryOtp` is generated with `crypto.randomInt`, never returned to sellers, allows at most 5 attempts, and is cleared on successful verify (`INV-06`). | SubOrder | `verifyDeliveryOtpAtomic()` under `FOR UPDATE` | `400 INVALID_OTP` / `429 OTP_ATTEMPTS` |
| BR-015 | Cancellation refund amounts are computed strictly server-side from IST time remaining before `pickupDeadline` (`INV-13`). | Order Cancel | `calcRefundAmount()` in `src/lib/refund.ts` | Unpaid `PENDING` = `₹0`; `CONFIRMED` buyer: `24h+` = 100%, `2–24h` = 50%, `<2h` = 0%; seller cancel = 100% |
| BR-016 | A `User` or `SellerProfile` cannot be deleted while active (`PENDING`/`CONFIRMED`/`AWAITING_PAYMENT`/`READY_FOR_OTP_VERIFICATION`) orders exist. | User / Seller | Account deletion guard | `409 ACTIVE_ORDERS_EXIST` |

### Security & Governance Rules

| ID | Rule | Applies to | Enforcement | Failure Behavior |
| --- | --- | --- | --- | --- |
| BR-017 | Seller `panNumber`, `gstNumber`, and `accountNumber` are encrypted at rest with AES-256-GCM; editing them resets `kycStatus` / `bankVerified`. | Seller | `src/lib/crypto.ts` + `seller.service.ts` | Re-verification required |
| BR-018 | Reusing a rotated refresh token immediately revokes all refresh tokens for that user. | Auth | `tokenService.rotateTokens()` | `401 REFRESH_TOKEN_INVALID` |
| BR-019 | `REVIEWER` admins receive masked PAN/account numbers and cannot suspend stores, view audit logs, or manage admins. | Admin | `requireSuperAdmin()` | `403 ADMIN_FORBIDDEN` |
| BR-020 | Every admin state mutation writes an `AdminAuditLog` record in the same transaction. | Admin | `adminService` transactions | Atomic commit or rollback |

---

## 8. State Machines & Transitions

### SubOrder Lifecycle

```text
PENDING ──► CONFIRMED ──► AWAITING_PAYMENT ──► READY_FOR_OTP_VERIFICATION ──► COMPLETED
   │            │                │
   ▼            ├──► CANCELLED   └── (link expired) ──► CONFIRMED
CANCELLED       └──► DISPUTED (Razorpay dispute)
```

| Transition | Allowed | Actor | Preconditions | Side Effects |
| --- | --- | --- | --- | --- |
| `PENDING → CONFIRMED` | Yes | Buyer (`/payments/verify`) or Webhook (`payment.captured`) | Valid HMAC signature, matching Razorpay order | `Payment(PAID)`, `OrderStatusHistory`, notifications |
| `PENDING → CANCELLED` | Yes | Buyer / Seller / Lazy Expiry / Cron | Unpaid hold | Restore stock, `refundAmount = 0`, `OrderStatusHistory` |
| `CONFIRMED → AWAITING_PAYMENT` | Yes | Seller (owner) | Valid SubOrder owned by seller | Create Razorpay Payment Link, store link ID/URL/expiry |
| `AWAITING_PAYMENT → CONFIRMED` | Yes | Webhook (`payment_link.expired`) | Link expired before capture | Clear payment link fields so seller can retry |
| `AWAITING_PAYMENT → READY_FOR_OTP_VERIFICATION` | Yes | Webhook (`payment_link.paid`) | Remaining balance captured | `Payment(REMAINING, PAID)`, generate CSPRNG 4-digit `deliveryOtp` |
| `READY_FOR_OTP_VERIFICATION → COMPLETED` | Yes | Seller (owner) | Correct 4-digit OTP, `otpAttempts < 5` | Clear `deliveryOtp`, create `Payout(PENDING)`, `OrderStatusHistory` |
| `CONFIRMED → CANCELLED` | Yes | Buyer / Seller / No-Show Cron | Cancellable state | Restore stock, server-calculated IST `Refund` row, reliability penalty if no-show |
| `COMPLETED / CANCELLED → *` | No | — | Terminal states | `409 INVALID_TRANSITION` |

---

## 9. Data That Must Exist

Core domain models persisted in PostgreSQL (`prisma/schema.prisma`): `User`, `RefreshToken`, `PasswordResetOtp`, `SellerProfile`, `PickupWindow`, `Product`, `PriceTier`, `Deal`, `CartSession`, `CartItem`, `Order`, `SubOrder`, `OrderItem`, `OrderStatusHistory`, `Payment`, `WebhookLog`, `Refund`, `Payout`, `SavedProduct`, `Review`, `Notification`, `PlatformConfig`, `AdminUser`, `AdminAuditLog`. Full relationship & invariant definitions live in `docs/DOMAIN_MODEL.md`.

---

## 10. External Integrations

| System | Purpose | Implementation |
| --- | --- | --- |
| **Razorpay** | Advance orders, Checkout modal, remaining Payment Links, HMAC webhooks | `razorpay` SDK singleton + `src/lib/razorpay.ts` constant-time HMAC |
| **Cloudinary** | Direct browser uploads for avatars, store photos, product photos | `POST /api/upload/sign`, `DELETE /api/upload/destroy` (owner-checked) |
| **India Post API** | Auto-fill city & state from 6-digit Indian PIN code | `GET /api/pincode` with 5s timeout & manual fallback |
| **Supabase PostgreSQL + PostGIS** | ACID relational data, spatial `ST_DWithin` search, trigram search | Prisma 7 + `@prisma/adapter-pg` + `pg.Pool` |
| **Upstash Redis** | Geo-catalog cache-aside + 3-layer rate limiting | `@upstash/redis` + `@upstash/ratelimit` (fail-open) |
| **AWS EventBridge + Lambda (`kridha-ims-monitor`)** | Scheduled deep-health polling & automated incident routing to external IMS | Polls `GET /api/internal/health` (`INTERNAL_HEALTH_TOKEN`) with rolling Redis telemetry |

---

## 11. Authorization Matrix

| Action | Public | Buyer | Verified Seller | Reviewer Admin | Super Admin |
| --- | --- | --- | --- | --- | --- |
| Browse products, deals, `/sellers/[id]`, `/health` | Yes | Yes | Yes | Yes | Yes |
| Cart, Saved lists, Place Orders, Cancel own orders | No | Yes | Yes (as Buyer) | No | No |
| Register as Seller (`/api/auth/register-as-seller`) | No | Yes | Already Seller | No | No |
| Create/Edit Products, Deals, Pickup Windows | No | No | Yes (verified only) | No | No |
| Request balance payment & Verify pickup OTP | No | No | Yes (own SubOrders) | No | No |
| View Seller Payouts & Reviews | No | No | Yes (own store) | No | No |
| Review & Verify/Reject Seller KYC (masked PII) | No | No | No | Yes | Yes |
| View decrypted KYC, Suspend Seller, Audit Log, Manage Admins | No | No | No | No | Yes |

---

## 12. Security Requirements

1. **Dual-Surface JWT Isolation:** User cookies (`kridha_access` 15m, `kridha_refresh` 7d path-scoped to `/api/auth`, `kridha_has_session` 7d) signed with `JWT_SECRET` are cryptographically isolated from Admin cookies (`kridha_admin`) signed with `ADMIN_JWT_SECRET`.
2. **Password & PIN Hashing:** Argon2id with static dummy hash equalization for user PINs; bcrypt cost-12 with brute-force lockout for admin passwords.
3. **At-Rest Field Encryption:** AES-256-GCM (`FIELD_ENCRYPTION_KEY`) on seller `panNumber`, `gstNumber`, and `accountNumber`.
4. **3-Layer Rate Limiting:** Per-IP, per-account login credential-stuffing (SHA-256 hashed phone key), and global auth DDoS circuit breaker via Redis.
5. **Webhook & Checkout Integrity:** Raw-body constant-time HMAC-SHA256 verification (`crypto.timingSafeEqual` with byte-length guard) + DB `@unique` (`P2002`) deduplication.
6. **Input & XSS Sanitization:** Strict Zod schemas on every route (`safeString()` strips HTML tags; `entityId()` restricts ID formats; open-redirect guard on `safeRedirect()`).
7. **IDOR Prevention:** Every SubOrder, CartItem, Product, PickupWindow, Notification, Review, and Cloudinary destroy call verifies authenticated ownership server-side.
8. **Admin Session Safety:** Unknown `/admin/*` URLs render a context-aware 404 with **Admin Panel** + **Admin Logout** rather than redirecting admins to the public homepage.

---

## 13. Non-functional Requirements

| ID | Category | Target |
| --- | --- | --- |
| NFR-001 | Consistency | Zero negative inventory (`available >= 0`) under concurrent multi-buyer checkout races. |
| NFR-002 | Idempotency | Concurrent duplicate Razorpay webhooks record exactly 1 `WebhookLog` and never double-confirm. |
| NFR-003 | Availability | Redis outage fails open for browsing and rate limits so checkout remains operational. |
| NFR-004 | Serverless Budget | Production `pg.Pool` capped at `max: 3` per Vercel lambda with 10s idle release. |
| NFR-005 | Observability | Every API request emits structured Pino JSON with `requestId`, `traceId`, `spanId`, `action`, `status`, and `ms`. |
| NFR-006 | Localization | Full conversational Hindi (`hi`) and English (`en`) support across storefront, cart, checkout, pay, and dashboards. |
| NFR-007 | Zero-Cost Hosting | Runs end-to-end on Vercel Hobby + Supabase Free + Upstash Free + AWS Free Tier ($0/month). |

---

## 14. Failure Expectations

| Dependency / Component | Expected Behavior on Failure |
| --- | --- |
| **Razorpay `orders.create`** | Checkout rolls back reserved stock, marks SubOrders `CANCELLED`, preserves buyer's cart, returns `502 RAZORPAY_ERROR`. |
| **Razorpay Checkout callback lost** | `payment.captured` webhook reconciles `PENDING → CONFIRMED` asynchronously. |
| **Razorpay Payment Link expires** | `payment_link.expired` webhook reverts `AWAITING_PAYMENT → CONFIRMED` so seller can issue a fresh link. |
| **Redis unavailable** | Cache reads fall back to PostgreSQL; rate limiters fail open and log errors; `/api/health` reports `degraded` (HTTP 200 if DB is up). |
| **PostgreSQL unavailable** | Transactions roll back cleanly; `/api/health` returns `down` (HTTP 503). |
| **India Post Pincode API timeout** | 5s `AbortController` timeout shows friendly hint while leaving City and State editable manually. |
| **Cloudinary upload failure** | Modal displays error without mutating saved product/store records; `LOAD_TEST_MODE=true` triggers an explicit warning banner on `/pay`. |

---

## 15. MVP Scope

### In Scope (Implemented Phases 1–19)
- Phone+PIN auth, atomic refresh rotation, PIN reset, guarded account deletion.
- Buyer-to-Seller onboarding wizard (wide 2-column desktop layout, field rules, PIN auto-fill, AES-256-GCM KYC encryption).
- Public e-commerce homepage (hero search, 10-category shelf, live deals, nearby wholesale grid), `/products`, `/products/[id]`, `/sellers/[id]`, `/health`, `/engineering`, `/our-story`, `/support`.
- Multi-seller cart (`₹1,000` minimum, step-aligned stepper, platform fee & advance preview), `/checkout`, `/pay` (event-driven `<Script>` Razorpay loader), `/profile/*` dashboard.
- Seller Hub (`/seller/dashboard`, `products` with KYC gate, `orders`, `deals`, `pickupWindows`, `reviews`, `payouts`, `notifications`).
- Isolated Admin Panel (`/admin/login`, `sellers`, `sellers/[userId]`, `audit`, `admins`) + context-aware `not-found.tsx` + 6 shortcut redirects.
- 81 passing tests (60 unit + 4 integration + 17 RBAC security) + production k6 load-testing suite (`loadtest/k6/`).
- Production observability & incident readiness: `@vercel/otel`, `/api/metrics`, `/api/internal/health`, `/api/internal/chaos`, AWS EventBridge + Lambda (`kridha-ims-monitor`) → IMS integration, and Mumbai (`bom1`) compute alignment.

### Out of Scope / Deferred
- Last-mile delivery riders, real-time WebSocket chat, live RazorpayX bank disbursements, paid SMS OTPs, automated GST e-invoicing.

---

## 16. Future Scope

- **Dispute Management UI:** Admin workbench for resolving `DISPUTED` SubOrders.
- **WhatsApp Business Notifications:** Order confirmation and OTP delivery over WhatsApp.

---

## 17. Resolved Decisions

| ID | Decision | Detail |
| --- | --- | --- |
| RD-001 | Self-pickup only | Eliminates delivery fleet costs; buyers inspect goods before settling balance. |
| RD-002 | 5% advance (`₹100–₹500`) + 2% platform fee (`₹10–₹500`) | Driven by singleton `PlatformConfig`, surfaced transparently on PDP, Cart, and Checkout. |
| RD-003 | ₹1,000 per-seller minimum order | Enforced in both `orderService.create` and Cart/Checkout UI. |
| RD-004 | Sorted `FOR UPDATE` row locks | Prevents oversells and AB-BA deadlocks across multi-item carts. |
| RD-005 | Dual Checkout verify + P2002 webhook | Instant confirmation with crash-safe async reconciliation. |
| RD-006 | Lazy 15m expiry + cron | Compatible with Vercel Hobby's daily cron limit. |
| RD-007 | Separate `AdminUser` & `ADMIN_JWT_SECRET` | Prevents privilege escalation from user tokens. |
| RD-008 | `kridha_has_session` 7d flag | Fixes expired-access redirect loop without widening `kridha_refresh` cookie path. |
| RD-009 | Step-aligned price tiers (`minQty + k * unitIncrement`) | Prevents `400 INVALID_QUANTITY` when clicking wholesale tier buttons. |
| RD-010 | Conversational Hindi + Buying/Selling nav | Natural day-to-day UP Hindi (`सामान`, `किलो`, `पेमेंट`, `रिव्यू`) and industry-standard `My Account` / `Buying` / `Selling` labels. |

---

## 18. Open Questions

| ID | Question | Impact |
| --- | --- | --- |
| OQ-001 | *(Resolved)* IMS alert routing | Wired via AWS EventBridge + Lambda (`kridha-ims-monitor`) polling `/api/internal/health` (`INTERNAL_HEALTH_TOKEN`). |
| OQ-002 | Should `PlatformConfig` have an Admin UI editor post-MVP? | Currently managed via seed/DB migration. |

---

## 19. Use Cases and Workflows

- **UC-001 Buyer Discovery:** Unauthenticated buyer lands on `/` → searches or picks a category → PostGIS filters verified Gorakhpur stores within 25 km → views bulk tiers & deal countdown on `/products/[id]`.
- **UC-002 Multi-Seller Checkout & Advance:** Buyer adds items from 2 sellers (each ≥ ₹1,000) → clicks Checkout → `POST /api/cart/checkout` locks stock in sorted ID order → Razorpay Checkout captures combined advance → `POST /api/payments/verify` confirms both `SubOrder`s.
- **UC-003 Store Pickup & OTP Settlement:** Buyer visits Store A during Morning IST slot → inspects sacks → Seller clicks *Request Balance Payment* → Buyer pays remaining amount via Razorpay link → `payment_link.paid` generates 4-digit OTP → Seller enters buyer's OTP → `SubOrder` becomes `COMPLETED` and `Payout(PENDING)` is queued.
- **UC-004 Seller Onboarding & Admin KYC:** Existing Buyer clicks *Start Selling* → completes 4-step `/seller-registration` → auth cache hydrates immediately → `/seller/products` shows *KYC Pending* → Admin logs in at `/admin/login`, verifies store at `/admin/sellers/[userId]` (recorded in `AdminAuditLog`) → Seller lists products immediately.

---

## 20. Acceptance Criteria

- **AC-001 (Concurrency):** Two concurrent buyers ordering the last 1 unit yield exactly one `201` and one `409 INSUFFICIENT_STOCK` with `available === 0` (verified in `_tests_/integration/orders.test.ts`).
- **AC-002 (Webhook Idempotency):** Two concurrent identical signed `payment.captured` webhooks both return `200` and create exactly 1 `WebhookLog` row.
- **AC-003 (Access Control):** All 15 protected API routes return `401` unauthenticated; Buyer gets `403` on seller routes; Seller without `kridha_admin` gets `401` on admin routes (verified in `_tests_/security/access-control.test.ts`).
- **AC-004 (Encryption & IST):** AES-256-GCM round-trips PAN/bank numbers, returns `null` on tampered auth tag, and IST conversions preserve midnight wrap-around dates (verified in `_tests_/unit/security-and-time.test.ts`).
- **AC-005 (Pricing & State Machine):** Unit tests verify tier selection, deal rounding, IST refund tiers, and valid/invalid `OrderStatus` transitions (60/60 unit tests passing).

---

## 21. MVP Success Definition

The MVP is complete when a buyer can discover nearby seeded products from the e-commerce homepage, complete a multi-seller checkout through Razorpay Test Mode, inspect and verify pickup via OTP, upgrade to a seller, get verified by an isolated Admin with an immutable audit trail, view payouts/reviews, and pass `npx tsc --noEmit && npm run lint && npm test && npm run build` with zero errors.
