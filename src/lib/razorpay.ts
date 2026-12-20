/**
 * Razorpay SDK singleton and cryptographic verification helpers.
 *
 * Security invariants:
 * - All HMAC-SHA256 comparisons check byte lengths BEFORE calling `crypto.timingSafeEqual`
 *   so missing or malformed headers never crash the handler with `RangeError`.
 * - Supports both webhook payload verification (`RAZORPAY_WEBHOOK_SECRET`) and
 *   client checkout callback verification (`RAZORPAY_KEY_SECRET`).
 */

import crypto from "crypto";
import Razorpay from "razorpay";

let _instance: Razorpay | null = null;

/**
 * Returns the warm-invocation singleton Razorpay SDK client.
 */
export function getRazorPay(): Razorpay {
  if (!_instance) {
    _instance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID!,
      key_secret: process.env.RAZORPAY_KEY_SECRET!,
    });
  }
  return _instance;
}

/**
 * Constant-time hex signature comparison that safely returns `false` on length mismatch.
 */
function timingSafeHexEqual(received: string, expected: string): boolean {
  if (!received || !expected) return false;
  const recvBuf = Buffer.from(received.trim(), "utf8");
  const expBuf = Buffer.from(expected.trim(), "utf8");
  if (recvBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(recvBuf, expBuf);
}

/**
 * Verifies a Razorpay webhook `x-razorpay-signature` header against the exact raw body string.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null | undefined,
  secret: string | undefined = process.env.RAZORPAY_WEBHOOK_SECRET,
): boolean {
  if (!signature || !secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  return timingSafeHexEqual(signature, expected);
}

/**
 * Verifies a Razorpay Checkout client callback signature:
 * `HMAC_SHA256(razorpayOrderId + "|" + razorpayPaymentId, RAZORPAY_KEY_SECRET)`.
 */
export function verifyCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string | null | undefined,
  secret: string | undefined = process.env.RAZORPAY_KEY_SECRET,
): boolean {
  if (!razorpayOrderId || !razorpayPaymentId || !signature || !secret) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`, "utf8")
    .digest("hex");
  return timingSafeHexEqual(signature, expected);
}

/**
 * Extracts a deterministic, non-colliding idempotency key for any Razorpay webhook event.
 *
 * Key rules:
 * - `payment.captured`: returns raw `payment.entity.id` (preserves compatibility with existing
 *   `WebhookLog.razorpayPaymentId` queries and tests).
 * - All other events (`payment.failed`, `payment_link.paid`, `payment_link.expired`,
 *   `refund.*`, `payment.dispute.*`): namespaces as `<event>:<entityId>` so multiple lifecycle
 *   events referencing the same payment/link/refund ID never collide or get silently dropped.
 */
export function extractWebhookIdempotencyKey(
  event: string,
  payload: Record<string, unknown>,
): { key: string; paymentId: string | null } | null {
  const p = (payload.payload ?? {}) as Record<
    string,
    { entity?: Record<string, unknown> } | undefined
  >;

  const paymentEntityId =
    typeof p.payment?.entity?.id === "string" ? p.payment.entity.id : null;
  const paymentLinkEntityId =
    typeof p.payment_link?.entity?.id === "string"
      ? p.payment_link.entity.id
      : null;
  const refundEntityId =
    typeof p.refund?.entity?.id === "string" ? p.refund.entity.id : null;
  const disputeEntityId =
    typeof p.dispute?.entity?.id === "string"
      ? p.dispute.entity.id
      : typeof p.dispute?.entity?.payment_id === "string"
        ? p.dispute.entity.payment_id
        : null;

  if (event === "payment.captured" && paymentEntityId) {
    return { key: paymentEntityId, paymentId: paymentEntityId };
  }

  if (event === "payment.failed" && paymentEntityId) {
    return { key: `payment.failed:${paymentEntityId}`, paymentId: paymentEntityId };
  }

  if (event === "payment_link.paid") {
    const id = paymentEntityId ?? paymentLinkEntityId;
    if (!id) return null;
    return { key: `payment_link.paid:${id}`, paymentId: paymentEntityId ?? `pl_${id}` };
  }

  if (event === "payment_link.expired" && paymentLinkEntityId) {
    return {
      key: `payment_link.expired:${paymentLinkEntityId}`,
      paymentId: null,
    };
  }

  if (
    (event === "refund.processed" || event === "refund.failed") &&
    refundEntityId
  ) {
    return { key: `${event}:${refundEntityId}`, paymentId: null };
  }

  if (
    (event === "payment.dispute.created" ||
      event === "payment.dispute.won" ||
      event === "payment.dispute.lost") &&
    disputeEntityId
  ) {
    return { key: `${event}:${disputeEntityId}`, paymentId: paymentEntityId };
  }

  // Fallback for other structured events carrying a payment or link ID
  const fallbackId =
    paymentEntityId ?? paymentLinkEntityId ?? refundEntityId ?? disputeEntityId;
  if (!fallbackId) return null;
  return { key: `${event}:${fallbackId}`, paymentId: paymentEntityId };
}
