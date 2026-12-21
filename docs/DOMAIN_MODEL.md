# Domain Model

```text
User 1 ── 0..N RefreshToken
User 1 ── 0..N PasswordResetOtp
User 1 ── 0..1 SellerProfile
User 1 ── 0..N CartSession
User 1 ── 0..N Order (as buyer)
User 1 ── 0..N SavedProduct
User 1 ── 0..N Review (as buyer)
User 1 ── 0..N Notification

SellerProfile 1 ── 0..N Product
SellerProfile 1 ── 0..N PickupWindow
SellerProfile 1 ── 0..N SubOrder
SellerProfile 1 ── 0..N Payout
SellerProfile 1 ── 0..N Review (as seller)

Product 1 ── 1..N PriceTier
Product 1 ── 0..N Deal
Product 1 ── 0..N CartItem
Product 1 ── 0..N OrderItem
Product 1 ── 0..N SavedProduct
Product 1 ── 0..N Review

CartSession 1 ── 0..N CartItem
CartSession 0..1 ── 0..N Order
CartItem N ── 1 PickupWindow

Order 1 ── 1..N SubOrder
SubOrder 1 ── 1..N OrderItem
SubOrder N ── 1 PickupWindow
SubOrder 1 ── 0..N OrderStatusHistory
SubOrder 1 ── 0..N Payment
SubOrder 1 ── 0..N Refund
SubOrder 1 ── 0..1 Payout
SubOrder 1 ── 0..N WebhookLog
SubOrder 1 ── 0..N Review

AdminUser 1 ── 0..N AdminAuditLog
PlatformConfig ── singleton configuration record (id = "singleton")
```

---

| Relationship | Cardinality |
| --- | --- |
| User -> RefreshToken / PasswordResetOtp | One-to-many; cascade delete on hard cleanup |
| User -> SellerProfile | One-to-one optional (`SellerProfile.userId` is primary key) |
| User -> CartSession / Order / SavedProduct / Notification | One-to-many |
| SellerProfile -> Product / PickupWindow / SubOrder / Payout | One-to-many |
| Product -> PriceTier | One-to-many (`>= 1` tier required for active catalog pricing) |
| Product -> Deal | One-to-many (at most one `ACTIVE` unexpired deal displayed) |
| CartSession -> CartItem | One-to-many; cascade delete when session expires/clears |
| Order -> SubOrder | One-to-many (1 per distinct seller in checkout) |
| SubOrder -> OrderItem | One-to-many (snapshot of quantity, unitPrice, subTotal) |
| SubOrder -> Payment / Refund / OrderStatusHistory / WebhookLog | One-to-many |
| SubOrder -> Payout | One-to-one optional (`Payout.subOrderId` is unique) |
| SubOrder -> Review | One-to-many (`(subOrderId, productId)` unique per verified pickup) |
| AdminUser -> AdminAuditLog | One-to-many (append-only governance trail) |

---

## Required constraints for schema design

| Entity | Owns | Lifecycle | Key Invariant | Owning Module |
| --- | --- | --- | --- | --- |
| `User` | 10-digit phone identity, Argon2id PIN hash, roles (`BUYER`, `SELLER`), language, reliability score, credit balance | Soft-deleted via `deletedAt` | `phone` is unique; default role is `[BUYER]`; cannot hard-delete while active orders exist | Auth / User |
| `RefreshToken` | SHA-256 token hash, expiry, IP/UA metadata, revocation state | Active → Revoked / Expired | `tokenHash` is unique; atomic conditional update prevents concurrent rotation races; reuse revokes entire family | Auth |
| `PasswordResetOtp` | 4-digit CSPRNG OTP hash, expiry, attempts, consumed flag | Active → Used / Expired | Expires after 10 minutes; bounded verification attempts | Auth |
| `SellerProfile` | Store address, PostGIS coordinates, store images, business type, AES-256-GCM encrypted PAN/GST/bank details, ratings | `profileStatus`: `PENDING / VERIFIED / DEACTIVATED`; `kycStatus`: `PENDING / VERIFIED / REJECTED` | `userId` is PK; only `VERIFIED` sellers may publish products via `POST /api/products/mine`; KYC/bank edits reset verification | Seller / Admin |
| `PickupWindow` | Bilingual labels (`labelEn`/`labelHi`), IST `startTime`/`endTime`, `daysActive` (ISO weekdays 1–7) | Soft-deleted via `deletedAt` | Belongs to one seller; `endTime > startTime`; at least 1 active weekday | Seller |
| `Product` | Bilingual names, category, unit, `minOrderQuantity`, `maxOrderQuantity`, `unitIncrement`, `available`, PostGIS point (`location`), images | `ACTIVE / DELETED` (+ `deletedAt`) | `available >= 0` enforced via sorted `FOR UPDATE` row locks; quantity must satisfy `(qty - minQty) % unitIncrement === 0` | Product |
| `PriceTier` | `minQty`, optional `maxQty`, `pricePerUnit` | Replaced atomically on product update | Highest tier with `minQty <= quantity` wins; seeded tiers align to `unitIncrement` | Product |
| `Deal` | `discountPercent` (1–100), `expiresAt` | `ACTIVE / EXPIRED` | Only one active unexpired deal applied on top of tier price via `applyDeal()` | Product / Deal |
| `CartSession` | Buyer's active cart container + 30-minute sliding `expiresAt` | Active → Expired | One active cart per buyer; cleared only after `orderService.create` commits | Cart |
| `CartItem` | Product, quantity, snapshot `unitPrice`/`subTotal`, `pickupWindowId`, `pickupDate` | Mutated until checkout | `@@unique([cartSessionId, productId, pickupWindowId, pickupDate])`; seller cannot add own product | Cart |
| `Order` | Parent multi-seller checkout envelope (`totalAmount`, `subTotal`, `platformFee`, `advanceAmount`, `razorpayAdvanceId`) | Derived from child `SubOrder`s | Single Razorpay advance order covers combined `advanceAmount` across all sellers | Order |
| `SubOrder` | Per-seller order slice (`shortId`, financials, `pickupDeadline`, `paymentLinkId/Url`, `deliveryOtp`, `otpAttempts`, cancellation metadata) | `PENDING → CONFIRMED → AWAITING_PAYMENT → READY_FOR_OTP_VERIFICATION → COMPLETED` (or `CANCELLED` / `DISPUTED`) | `shortId` is unique; `deliveryOtp` is never exposed to sellers and is cleared atomically on verification (`INV-06`) | Order / Payment |
| `OrderItem` | Immutable line-item snapshot (`quantity`, `unitPrice`, `subTotal`) | Append-only | Frozen at checkout so future price-tier edits never alter historical orders | Order |
| `OrderStatusHistory` | Immutable transition audit (`fromStatus`, `toStatus`, `note`, `createdAt`) | Append-only | Written inside the same Prisma transaction as every `SubOrder` status transition | Order |
| `Payment` | Razorpay payment ledger (`ADVANCE` or `REMAINING`, `amount`, `razorpayOrderId`, `razorpayPaymentId`) | `CREATED → PAID / FAILED` | Amount is always server-derived, never client-supplied | Payment |
| `WebhookLog` | Razorpay webhook deduplication record (`razorpayPaymentId`, `eventType`, `subOrderId`) | Append-only | `razorpayPaymentId` is `@unique` (`INV-03`); Prisma `P2002` resolves concurrent duplicate webhook deliveries atomically | Payment |
| `Refund` | Cancellation refund ledger (`amount`, `reason`, `razorpayRefundId`) | `INITIATED → PROCESSED / FAILED` | Server-computed from IST refund tier (`24h+`: 100%, `2–24h`: 50%, `<2h`: 0%; seller cancel: 100%); unpaid `PENDING` cancel yields `₹0` | Order / Payment |
| `Payout` | Net seller settlement (`totalAmount - platformFee`) queued on OTP completion | `PENDING → PROCESSING → PAID / FAILED` | `subOrderId` is `@unique` (at most one payout per completed SubOrder) | Payment / Cron |
| `SavedProduct` | Buyer bookmarks (`FAVOURITE` or `SAVED_FOR_LATER`) | Created / Deleted | `@@unique([userId, productId, type])` | Saved |
| `Review` | 1–5 star rating + optional comment | Created / Edited / Deleted | `@@unique([subOrderId, productId])`; only allowed on `COMPLETED` SubOrders owned by the buyer | Review |
| `Notification` | In-app buyer/seller alerts (`type`, `title`, `body`, `read`) | `UNREAD → READ` | Scoped strictly to `userId` | Notification |
| `PlatformConfig` | Singleton platform economics (`platformFeePercent=2.0`, `minPlatformFee=10`, `maxPlatformFee=500`, `minOrderAmountPerSeller=1000`, `advancePercent=5.0`, `advanceMinAmount=100`, `advanceCapAmount=500`, `noShowPenalty=20`, `reliabilityDecrement=15`) | Singleton upsert | Authoritative server source for checkout math | Platform |
| `AdminUser` | Isolated admin operator (`email`, bcrypt-12 `passwordHash`, `role`: `REVIEWER / SUPER_ADMIN`, `failedAttempts`, `lockedUntil`) | Active / Locked / Deactivated | `email` is unique; completely separate table and secret from buyer/seller `User` | Admin |
| `AdminAuditLog` | Immutable governance trail (`adminId`, `action`, `targetId`, `note`) | Append-only | Written atomically alongside every seller verify/reject/suspend or admin creation | Admin |

### Core uniqueness and indexes

- `User.phone` is unique; `AdminUser.email` is unique.
- `RefreshToken.tokenHash` is unique, indexed on `(userId, revoked)`.
- `Product.location` (PostGIS `geography(Point, 4326)`) has a **GiST spatial index** powering `ST_DWithin` radius queries (1–50 km).
- `Product.nameEn` and `Product.nameHi` have **GIN `pg_trgm` trigram indexes** for typo-tolerant bilingual search.
- `CartItem` enforces `@@unique([cartSessionId, productId, pickupWindowId, pickupDate])`.
- `SubOrder.shortId` is unique (`KR-YYYY-XXXX`); indexed on `(sellerId, status)` and `(orderId)`.
- `WebhookLog.razorpayPaymentId` is unique (`INV-03`): raw `paymentId` for `payment.captured`, namespaced `<event>:<entityId>` for all other Razorpay events.
- `Payout.subOrderId` is unique so concurrent OTP or cron retries can never generate duplicate payouts.
- `SavedProduct` enforces `@@unique([userId, productId, type])`; `Review` enforces `@@unique([subOrderId, productId])`.

### SubOrder lifecycle

```text
PENDING (15m stock hold; advance unpaid)
  ├── advance verified / webhook captured ──► CONFIRMED
  ├── 15m hold expires (lazy or cron) ──────► CANCELLED (stock restored, ₹0 refund)
  └── buyer/seller cancels ─────────────────► CANCELLED (stock restored, ₹0 refund)

CONFIRMED (advance paid; awaiting store visit)
  ├── seller requests balance payment link ─► AWAITING_PAYMENT
  ├── buyer/seller cancels ─────────────────► CANCELLED (stock restored + IST tier Refund)
  └── pickup window missed (no-show cron) ──► CANCELLED (reliability penalty applied)

AWAITING_PAYMENT (Razorpay payment link sent)
  ├── payment_link.paid webhook ────────────► READY_FOR_OTP_VERIFICATION (CSPRNG 4-digit OTP generated)
  └── payment_link.expired webhook ─────────► CONFIRMED (clears link so seller can re-issue)

READY_FOR_OTP_VERIFICATION (100% paid; buyer at counter)
  └── seller verifies 4-digit OTP (≤5 tries)► COMPLETED (deliveryOtp cleared, Payout queued)

DISPUTED (chargeback / Razorpay payment.dispute.created)
```

`COMPLETED` and `CANCELLED` are terminal states. Every transition validates against the canonical state machine in `src/lib/state-machine.ts` and persists an `OrderStatusHistory` entry in the same Prisma transaction.

### Seller KYC & profile lifecycle

```text
Buyer registers store (POST /api/auth/register-as-seller)
  └── SellerProfile created: profileStatus = PENDING, kycStatus = PENDING, bankVerified = false
      User.roles upgraded to [BUYER, SELLER]

Admin REVIEWER / SUPER_ADMIN reviews at /admin/sellers/[userId]
  ├── VERIFY  ──► profileStatus = VERIFIED, kycStatus = VERIFIED, bankVerified = true (can list products)
  ├── REJECT  ──► kycStatus = REJECTED (cannot list products; may re-submit via PATCH /api/sellers/profile)
  └── SUSPEND (SUPER_ADMIN) ──► profileStatus = DEACTIVATED (hidden from public storefront & catalog)
```

Editing PAN, GST, or bank account fields via `PATCH /api/sellers/profile` automatically resets `kycStatus` / `bankVerified` to `PENDING` / `false` until re-verified by an admin.

### Payment, refund & payout lifecycle

```text
Payment:  CREATED ──► PAID | FAILED
Refund:   INITIATED ──► PROCESSED | FAILED
Payout:   PENDING ──► PROCESSING ──► PAID | FAILED
```

- **Advance formula:** `MIN(advanceCapAmount=500, MAX(advanceMinAmount=100, sellerTotal * 0.05))` per seller.
- **Platform fee formula:** `MIN(maxPlatformFee=500, MAX(minPlatformFee=10, sellerTotal * 0.02))` per seller (included in buyer total, deducted from seller payout).
- **Remaining payment:** `sellerTotal - advanceAmount`.
- **Net seller payout:** `sellerTotal - platformFee` (queued on `COMPLETED`).

### Audit, encryption & reliability entities

- `SellerProfile` sensitive PII (`panNumber`, `gstNumber`, `accountNumber`) is encrypted via AES-256-GCM (`src/lib/crypto.ts`) using `FIELD_ENCRYPTION_KEY` before database storage; `REVIEWER` admins see masked values only (`****9012`, `AB******4F`), while `SUPER_ADMIN` can inspect decrypted KYC on detail review.
- `AdminAuditLog` and `OrderStatusHistory` are append-only audit trails written inside the same database transaction as the mutation they record.
- `WebhookLog` acts as an atomic database lock via `@unique` (`P2002`), preventing duplicate webhook side effects across serverless cold starts without requiring distributed Redis locks.
