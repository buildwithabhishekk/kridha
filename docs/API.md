# Kridha API Reference

**Base path:** `/api` — every path below is relative to it.
**Source hierarchy:** Implemented Next.js 16 Route Handlers (`src/app/api/**`) + `src/proxy.ts` + `src/schemas/index.ts` + `prisma/schema.prisma`.

---

## 1. Conventions (defined once, referenced everywhere)

### 1.1 Modules and path groups

| Group | Prefix | Endpoints |
| --- | --- | --- |
| Auth | `/auth` | A1–A9 |
| Users | `/users` | U1–U5 |
| Sellers & Public Storefronts | `/sellers` | S1–S7 |
| Pickup Windows | `/pickup-windows` | PW1–PW4 |
| Products & Deals | `/products` | P1–P13 |
| Saved & Cart | `/saved`, `/cart` | SV1–SV3, C1–C6 |
| Orders & Payments | `/orders`, `/payments`, `/webhooks` | O1–O6, PM1, W1 |
| Reviews & Notifications | `/reviews`, `/notifications` | R1–R4, N1–N5 |
| Media & Utilities | `/upload`, `/pincode` | M1–M2, UT1 |
| Admin (Isolated Surface) | `/admin` | AD1–AD9 |
| Cron & Observability | `/cron`, `/health`, `/metrics` | CR1–CR2, OB1–OB2 |

### 1.2 Authentication

| | User / Seller APIs | Admin APIs (`/api/admin/*`) | Webhook (`W1`) | Cron (`CR1–CR2`) |
| --- | --- | --- | --- | --- |
| Credential | `kridha_access` JWT (**15 min**, HS256, `JWT_SECRET`) | `kridha_admin` JWT (HS256, `ADMIN_JWT_SECRET`) | `x-razorpay-signature` HMAC-SHA256 | `Authorization: Bearer <CRON_SECRET>` |
| Refresh / Session | `kridha_refresh` (**7 days**, `HttpOnly`, `Path=/api/auth`) + `kridha_has_session=1` (`HttpOnly`, `Path=/`) | Separate admin login; no shared cookie with users | N/A | Constant-time `crypto.timingSafeEqual` |
| Access Claims | `{ userId, roles: ("BUYER"\|"SELLER")[], lang }` | `{ adminId, role: "REVIEWER"\|"SUPER_ADMIN", type: "admin" }` | Raw body bytes verified with `RAZORPAY_WEBHOOK_SECRET` | Exact secret match |

**Guard behaviour (`src/proxy.ts`):**
- Protected `/api/*` endpoints always return `401 UNAUTHENTICATED` JSON (never a `307` redirect) so the browser Axios client performs single-flight refresh (`POST /api/auth/refresh`) and replays queued requests.
- `/admin/login` and all non-`/api/` pages exit `proxy.ts` cleanly without falling into the API JSON auth gate.
- Refresh token rotation (`POST /api/auth/refresh`) executes an atomic conditional update; presenting a previously rotated token revokes all sessions for that user.

### 1.3 Authorization — gates in this order

```text
Gate 0  Proxy Rate Limit & JWT Verification    429 RATE_LIMITED | 401 UNAUTHENTICATED
Gate 1  Role / Surface Check                   403 FORBIDDEN | 403 ADMIN_FORBIDDEN
Gate 2  Ownership / Verification Check         403 FORBIDDEN | 403 SELLER_NOT_VERIFIED
Gate 3  Zod Validation & Business Invariants   400 VALIDATION_ERROR | 400 INVALID_QUANTITY | 409 INSUFFICIENT_STOCK
```

### 1.4 Headers

| Header | Direction | Required | Notes |
| --- | --- | --- | --- |
| `Cookie` | Request | Auth routes | `kridha_access`, `kridha_refresh` (`/api/auth` only), `kridha_admin` (`/api/admin` only) |
| `Content-Type: application/json` | Request | JSON writes | Required on POST/PATCH |
| `x-razorpay-signature` | Request | `W1` only | Hex HMAC-SHA256 of exact raw request text |
| `Authorization: Bearer <secret>` | Request | `CR1–CR2` only | Matched via constant-time comparison |
| `X-RateLimit-Remaining` | Response | On `429` | Remaining tokens in window |

### 1.5 Envelope

```json
{ "success": true, "data": { } }
{ "success": true, "data": [ ], "meta": { "page": 1, "limit": 20, "total": 42, "hasMore": true } }
{ "success": false, "code": "INSUFFICIENT_STOCK", "message": "Requested quantity exceeds available stock.", "details": { } }
```

### 1.6 Naming, types, time

JSON fields use `camelCase` (except PostGIS raw-query `distance_km` and `min_price` on `GET /api/products`). Timestamps are ISO 8601 UTC; all pickup window cutoffs, active weekday checks, and cancellation refund tiers evaluate in **IST (`Asia/Kolkata`, UTC+5:30)** via `src/lib/time.ts`. Monetary values are INR rounded to 2 decimal places (`roundMoney()`).

### 1.7 HTTP status semantics

| Status | Meaning |
| --- | --- |
| `200` | Read, update, logout, payment verify, webhook ack (all verified/ignored webhooks return 200) |
| `201` | Created resource (signup, seller registration, product, deal, cart item, order, review, admin user) |
| `400` | Validation error (`VALIDATION_ERROR`), `INVALID_QUANTITY`, `BELOW_MINIMUM_ORDER`, `INVALID_PICKUP_DATE`, `WINDOW_UNAVAILABLE`, `INVALID_OTP`, `CART_EMPTY` |
| `401` | `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_INVALID`, `ADMIN_UNAUTHORIZED` |
| `403` | `FORBIDDEN`, `SELLER_NOT_VERIFIED`, `ADMIN_FORBIDDEN`, `ADMIN_ACCOUNT_LOCKED` |
| `404` | `PRODUCT_NOT_FOUND`, `SELLER_NOT_FOUND`, `SUBORDER_NOT_FOUND`, `CART_ITEM_NOT_FOUND`, `REVIEW_NOT_FOUND`, `NOTIFICATION_NOT_FOUND` |
| `409` | `INSUFFICIENT_STOCK`, `PHONE_EXISTS`, `STORE_EXISTS`, `ALREADY_SAVED`, `INVALID_TRANSITION`, `ACTIVE_ORDERS_EXIST` |
| `429` | `RATE_LIMITED`, `OTP_ATTEMPTS` |
| `502 / 503 / 500` | `RAZORPAY_ERROR`, `SERVICE_UNAVAILABLE` (`/api/health` total outage), `INTERNAL_ERROR` |

### 1.8 Error catalogue (summary)

Every error maps through `src/lib/handleError.ts` and `src/lib/errors.ts`: Zod validation errors map to `400 VALIDATION_ERROR` with structured field details; Prisma `P2002` maps to `409`; unexpected exceptions log full context via Pino (`traceId`/`spanId`) and return generic `500 INTERNAL_ERROR` without leaking stack traces or SQL text.

### 1.9 Pagination

Offset pagination (`page` default `1`, `limit` default `20`, max `50`) returning `meta: { page, limit, total, hasMore }` across product discovery, orders, reviews, saved lists, and notifications.

### 1.10 Rate limits (3-layer Upstash Redis, fail-open)

| Layer | Scope | Key | Protected Paths |
| --- | --- | --- | --- |
| Layer 1 | Per-IP | `ip:<pathname>:<ip>` | General API (`generalLimiter`), Auth (`authLimiter`), Refresh (`refreshLimiter`), Admin login (`adminAuthLimiter`) |
| Layer 2 | Per-Account | `account:<sha256(phone)>` | `POST /api/auth/login` (credential stuffing / 4-digit PIN brute-force guard) |
| Layer 3 | Global Auth | `global:auth` | All `AUTH_PATHS` (`signup`, `login`, `reset-pin-request`, `reset-pin`) DDoS circuit breaker |

Webhooks (`/api/webhooks/razorpay`) and Cron (`/api/cron/*`) bypass IP rate limiting because they are authenticated by HMAC signature or `CRON_SECRET`.

### 1.11 Consistency, idempotency, async

- **Checkout (`POST /api/cart/checkout` & `POST /api/orders`):** Sorted `SELECT ... FOR UPDATE` on `Product` rows guarantees `available >= 0` and eliminates deadlocks.
- **Webhook (`W1`):** Atomic `WebhookLog.create()` (`@unique` `P2002`) guarantees exactly-once business effect per Razorpay event.
- **OTP Handoff (`O6`):** Atomic row lock verifies OTP, clears `deliveryOtp`, transitions to `COMPLETED`, and creates unique `Payout`.
- **Telemetry:** OTLP metric/trace pushes run asynchronously inside Next.js `after()` without adding response latency.

---

## 2. Endpoint Index (60 Routes)

Roles: **Public**, **User** (any logged-in buyer/seller), **Buyer**, **Seller** (verified where noted), **Reviewer** (`REVIEWER` or `SUPER_ADMIN`), **SuperAdmin** (`SUPER_ADMIN`), **Webhook** (HMAC), **Cron** (`CRON_SECRET`).

### Auth (`/api/auth`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| A1 | `POST /auth/signup` | Register new Buyer (10-digit phone + 4-digit Argon2id PIN) | Public | 201 |
| A2 | `POST /auth/login` | Authenticate phone+PIN, set HttpOnly cookies | Public | 200 |
| A3 | `GET /auth/me` | Return current authenticated user (`null` if guest) | Public | 200 |
| A4 | `POST /auth/refresh` | Atomic refresh token rotation (revokes family on reuse) | Refresh cookie | 200 |
| A5 | `POST /auth/logout` | Revoke current refresh token & clear all auth cookies | Public/User | 200 |
| A6 | `POST /auth/logout-all` | Revoke all active refresh sessions for user | User | 200 |
| A7 | `POST /auth/reset-pin-request` | Generate 4-digit CSPRNG PIN reset OTP (10m expiry) | Public | 200 |
| A8 | `POST /auth/reset-pin` | Verify OTP & update Argon2id PIN hash | Public | 200 |
| A9 | `POST /auth/register-as-seller` | Upgrade Buyer → `[BUYER, SELLER]` with encrypted KYC/bank & pickup windows | User | 201 |

### Users (`/api/users`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| U1 | `GET /users/me` | Fetch full authenticated user profile | User | 200 |
| U2 | `PATCH /users/me` | Update name, address, or `preferredLang` (`en`/`hi`) | User | 200 |
| U3 | `DELETE /users/me` | PIN-verified soft delete (blocked if active orders exist) | User | 200 |
| U4 | `POST /users/me/avatar` | Save Cloudinary avatar URL & `publicId` | User | 200 |
| U5 | `DELETE /users/me/avatar` | Remove avatar & destroy Cloudinary asset | User | 200 |

### Sellers & Public Storefronts (`/api/sellers`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| S1 | `GET /sellers/profile` | Get own `SellerProfile` (PAN/account masked) | Seller | 200 |
| S2 | `PATCH /sellers/profile` | Update store/KYC/bank (KYC/bank edits reset verification) | Seller | 200 |
| S3 | `DELETE /sellers/profile` | PIN-verified seller profile removal (keeps Buyer account) | Seller | 200 |
| S4 | `GET /sellers/profile/images` | List store gallery images | Seller | 200 |
| S5 | `POST /sellers/profile/images` | Append up to 5 store gallery images | Seller | 201 |
| S6 | `DELETE /sellers/profile/images/[publicId]` | Delete owned store image from DB + Cloudinary | Seller | 200 |
| S7 | `GET /sellers/payouts` | Seller payout ledger & gross/fee/net earnings summary | Seller | 200 |
| S8 | `GET /sellers/[id]` | Public verified storefront (safe metadata, windows, products, reviews — zero PII) | Public | 200 |

### Pickup Windows (`/api/pickup-windows`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| PW1 | `GET /pickup-windows` | List seller's active IST pickup windows | Seller | 200 |
| PW2 | `POST /pickup-windows` | Create bilingual IST pickup window (`endTime > startTime`) | Seller | 201 |
| PW3 | `PATCH /pickup-windows/[id]` | Edit owned pickup window | Seller | 200 |
| PW4 | `DELETE /pickup-windows/[id]` | Soft-delete owned pickup window | Seller | 200 |

### Products & Deals (`/api/products`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| P1 | `GET /products` | PostGIS radius discovery (1–50 km), multi-category, `pg_trgm` search, deal/brand/price filters | Public | 200 |
| P2 | `GET /products/deals` | Nearby active deal listings | Public | 200 |
| P3 | `GET /products/[id]` | Product detail with tiers, active deal, seller rating, and pickup windows | Public | 200 |
| P4 | `PATCH /products/[id]` | Update owned product & replace price tiers | Seller | 200 |
| P5 | `DELETE /products/[id]` | Soft-delete owned product & invalidate caches | Seller | 200 |
| P6 | `GET /products/mine` | Seller's own catalog with order counts | Seller | 200 |
| P7 | `POST /products/mine` | Create product with tiers (requires `profileStatus === "VERIFIED"`) | Seller (Verified) | 201 |
| P8 | `GET /products/mine/[id]` | Fetch single owned product for editing | Seller | 200 |
| P9 | `PATCH /products/mine/[id]` | Update owned product | Seller | 200 |
| P10 | `DELETE /products/mine/[id]` | Soft-delete owned product | Seller | 200 |
| P11 | `GET /products/deals/mine` | List seller's active/expired/all deals | Seller | 200 |
| P12 | `POST /products/[id]/deal` | Create percentage deal on owned product | Seller | 201 |
| P13 | `PATCH /products/[id]/deal` & `DELETE /products/[id]/deal` | Edit or expire/remove deal on owned product | Seller | 200 |

### Saved & Cart (`/api/saved`, `/api/cart`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| SV1 | `GET /saved` | List `FAVOURITE` / `SAVED_FOR_LATER` or check single `productId` | Buyer | 200 |
| SV2 | `POST /saved` | Add product to `FAVOURITE` or `SAVED_FOR_LATER` | Buyer | 201 |
| SV3 | `DELETE /saved/[id]` | Remove saved bookmark | Buyer | 200 |
| C1 | `GET /cart` | Get or create active 30m `CartSession` with items & summary | Buyer | 200 |
| C2 | `POST /cart` | Add/merge item (validates step bounds, stock, IST pickup window) | Buyer | 201 |
| C3 | `DELETE /cart` | Clear all items in active cart | Buyer | 200 |
| C4 | `PATCH /cart/[itemId]` | Update quantity (recomputes tier + deal price) | Buyer | 200 |
| C5 | `DELETE /cart/[itemId]` | Remove single cart item | Buyer | 200 |
| C6 | `POST /cart/checkout` | Atomic multi-seller checkout (locks stock, creates Order + SubOrders + Razorpay order, clears cart) | Buyer | 201 |

### Orders, Payments & Webhooks (`/api/orders`, `/api/payments`, `/api/webhooks`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| O1 | `GET /orders` | Paginated buyer or seller SubOrder list (strips `deliveryOtp` for sellers) | User | 200 |
| O2 | `POST /orders` | Direct single-seller order creation (sorted `FOR UPDATE` stock lock) | Buyer | 201 |
| O3 | `GET /orders/[id]` | SubOrder detail with items, status history, payments, refunds (`deliveryOtp` buyer-only) | Buyer / Seller owner | 200 |
| O4 | `PATCH /orders/[id]/cancel` | Atomic cancel, stock restore, and server-computed IST refund | Buyer / Seller owner | 200 |
| O5 | `POST /orders/[id]/request-payment` | Issue Razorpay Payment Link for `remainingAmount` (`CONFIRMED → AWAITING_PAYMENT`) | Seller owner | 200 |
| O6 | `POST /orders/[id]/verify-otp` | Atomic row-locked 4-digit OTP check, clear OTP, `COMPLETED` + `Payout(PENDING)` | Seller owner | 200 |
| PM1 | `POST /payments/verify` | Verify Razorpay Checkout HMAC-SHA256 signature & confirm advance | Buyer | 200 |
| W1 | `POST /webhooks/razorpay` | Verify raw-body HMAC + `WebhookLog` `P2002` idempotency across 8 Razorpay events | Webhook (HMAC) | 200 |

### Reviews & Notifications (`/api/reviews`, `/api/notifications`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| R1 | `GET /reviews` | Public paginated reviews by `productId` or `sellerId` with average rating | Public | 200 |
| R2 | `POST /reviews` | Submit 1–5 star review for own `COMPLETED` SubOrder | Buyer | 201 |
| R3 | `PATCH /reviews/[id]` | Edit own review | Buyer | 200 |
| R4 | `DELETE /reviews/[id]` | Delete own review & recalculate seller rating | Buyer | 200 |
| N1–N5 | `GET /notifications`, `GET/PATCH/DELETE /notifications/[id]`, `PATCH /notifications/read-all` | List with `unreadCount`, inspect, mark read, mark all read, delete | User | 200 |

### Media & Utilities (`/api/upload`, `/api/pincode`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| M1 | `POST /upload/sign` | Generate signed Cloudinary upload params scoped to folder | User | 200 |
| M2 | `DELETE /upload/destroy` | Ownership-verified Cloudinary asset deletion | User | 200 |
| UT1 | `GET /pincode?pincode=XXXXXX` | Proxy India Post API to resolve city & state | Public | 200 |

### Isolated Admin Surface (`/api/admin`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| AD1 | `POST /admin/auth/login` | Admin email + bcrypt-12 login (sets `kridha_admin` cookie; brute-force lockout) | Public | 200 |
| AD2 | `POST /admin/auth/logout` | Clear `kridha_admin` cookie | Public/Admin | 200 |
| AD3 | `GET /admin/auth/me` | Current authenticated admin profile & role | Reviewer | 200 |
| AD4 | `GET /admin/sellers` | Filterable paginated seller applications (`PENDING`, `VERIFIED`, `DEACTIVATED`) | Reviewer | 200 |
| AD5 | `GET /admin/sellers/[userId]` | Seller KYC detail (masked for `REVIEWER`, decrypted for `SUPER_ADMIN`) | Reviewer | 200 |
| AD6 | `PATCH /admin/sellers/[userId]` | `VERIFY`, `REJECT` (Reviewer+); `SUSPEND` (SuperAdmin) + atomic `AdminAuditLog` | Reviewer / SuperAdmin | 200 |
| AD7 | `GET /admin/admins` | List all admin accounts and lockout status | SuperAdmin | 200 |
| AD8 | `POST /admin/admins` | Create `REVIEWER` or `SUPER_ADMIN` (12+ char password) + audit log | SuperAdmin | 201 |
| AD9 | `GET /admin/audit` | Query immutable `AdminAuditLog` filtered by `targetId` / `adminId` | SuperAdmin | 200 |

### Cron, Observability & Internal Monitoring (`/api/cron`, `/api/health`, `/api/metrics`, `/api/internal/*`)

| ID | Method + Path | Purpose | Who | Success |
| --- | --- | --- | --- | --- |
| CR1 | `GET /cron/expire-orders` | Expire 15m unpaid `PENDING` holds + mark missed pickup no-shows with reliability penalty | Cron (`CRON_SECRET`) | 200 |
| CR2 | `GET /cron/transfer-advances` | Process queued `Payout(PENDING)` entries for completed SubOrders | Cron (`CRON_SECRET`) | 200 |
| OB1 | `GET /health` | Live PostgreSQL (`SELECT 1`) + Redis (`PING`) health probe (`200` ok/degraded, `503` down) | Public | 200 / 503 |
| OB2 | `GET /metrics` | Prometheus text exposition of HTTP, order, payment, auth, and rate-limit metrics | `METRICS_SECRET` (Bearer) | 200 |
| OB3 | `GET /internal/health` | Deep health + rolling Redis telemetry probe for AWS EventBridge/Lambda IMS monitor (bypassed in `proxy.ts`) | `INTERNAL_HEALTH_TOKEN` (Bearer) | 200 / 503 |
| OB4 | `POST` / `DELETE /internal/chaos` | TTL-bounded chaos drill controls (gated by `CHAOS_ENABLED`) | `INTERNAL_CHAOS_TOKEN` (Bearer) | 200 |

---

## 3. Shared Types & Financial Contract

- **`PriceTier`:** `{ id, productId, minQty, maxQty: number | null, pricePerUnit }`
- **`ProductFeedItem`:** `{ id, nameEn, nameHi, description, category, isBranded, unit, unitIncrement, minOrderQuantity, available, imageUrls, city, distance_km, min_price, dealDiscountPercent, dealExpiresAt, priceTiers, seller: { id, storeName, reliabilityScore, sellerRating } }`
- **`SubOrder` Financial Breakdown:**
  - `totalAmount` = sum of `OrderItem.subTotal` (after tier + active deal)
  - `platformFee` = `roundMoney(clamp(totalAmount * 0.02, 10, 500))` (included in total, deducted from seller payout)
  - `advanceAmount` = `roundMoney(clamp(totalAmount * 0.05, 100, 500))`
  - `remainingAmount` = `roundMoney(totalAmount - advanceAmount)`
  - `Payout.amount` = `roundMoney(totalAmount - platformFee)`

---

## 4. Closed Decisions (API Alignment)

| Area | Final Decision |
| --- | --- |
| Public storefront proxy gate | `PUBLIC_GET_PATTERNS` explicitly allows `GET /api/sellers/[id]` while excluding `/api/sellers/profile*` and `/api/sellers/payouts`. |
| Non-API routes in `proxy.ts` | Non-`/api/` paths (including `/admin/login`) return `NextResponse.next()` after page cookie guards so they never hit the API JSON `401` gate. |
| Webhook idempotency key | `payment.captured` stores raw `paymentId`; all other 7 events store `<event>:<entityId>` in `WebhookLog.razorpayPaymentId`. |
| Client IP consistency | Both `/api/auth/login` and `/api/auth/refresh` extract first-hop `x-forwarded-for` before `x-real-ip` to prevent false IP-change warnings. |
| Step-aligned tiers | Seeded Tier 2 `minQty` equals `minOrderQuantity * 4 + unitIncrement`, and PDP tier clicks snap up to `minQty + k * unitIncrement`. |
