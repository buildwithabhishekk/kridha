/**
 * Razorpay SDK singleton and cryptographic verification helpers,
 * wrapped with TTL-based chaos injection and rolling payment telemetry.
 */

import crypto from "crypto";
import Razorpay from "razorpay";
import { createChaosError, getChaosRule, sleep } from "./chaos";
import { recordTelemetry } from "./telemetry";

let _instance: Razorpay | null = null;

async function withPaymentChaos<T>(
  isHealthProbe: boolean,
  fn: () => Promise<T>,
): Promise<T> {
  const rule = await getChaosRule("payments");
  const applies = Boolean(rule && (isHealthProbe || rule.scope === "all"));
  const start = Date.now();

  try {
    if (applies && rule?.mode === "down") {
      throw createChaosError(
        "CHAOS_PAYMENTS_DOWN: Razorpay gateway unavailable",
        { statusCode: 502 },
      );
    }
    if (applies && !isHealthProbe && rule?.mode === "error_spike") {
      throw createChaosError(
        "CHAOS_PAYMENTS_ERROR_SPIKE: Razorpay gateway error",
        { statusCode: 502 },
      );
    }
    if (applies && rule?.mode === "latency" && rule.delayMs) {
      await sleep(rule.delayMs);
    }
    const result = await fn();
    if (Date.now() - start > 2500) {
      void recordTelemetry("payment_slow");
    }
    return result;
  } catch (err) {
    void recordTelemetry("payment_errors");
    throw err;
  }
}

function wrapAsyncMethod<TArgs extends unknown[], TResult>(
  target: object,
  methodName: string,
  isHealthProbe: boolean,
): void {
  const record = target as Record<string, unknown>;
  const raw = record[methodName];
  if (typeof raw !== "function") return;

  const orig = (raw as (...args: TArgs) => Promise<TResult>).bind(target);
  record[methodName] = (...args: TArgs): Promise<TResult> =>
    withPaymentChaos(isHealthProbe, () => orig(...args));
}

function wrapRazorpayInstance(client: Razorpay): Razorpay {
  if (client.orders) {
    wrapAsyncMethod(client.orders, "create", false);
    wrapAsyncMethod(client.orders, "fetch", false);
    wrapAsyncMethod(client.orders, "all", true);
  }

  if (client.payments) {
    wrapAsyncMethod(client.payments, "fetch", false);
  }

  if (client.paymentLink) {
    wrapAsyncMethod(client.paymentLink, "create", false);
  }

  return client;
}

/**
 * Returns the warm-invocation singleton Razorpay SDK client.
 */
export function getRazorPay(): Razorpay {
  if (!_instance) {
    _instance = wrapRazorpayInstance(
      new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID!,
        key_secret: process.env.RAZORPAY_KEY_SECRET!,
      }),
    );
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
    return {
      key: `payment_link.paid:${id}`,
      paymentId: paymentEntityId ?? `pl_${id}`,
    };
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

  const fallbackId =
    paymentEntityId ?? paymentLinkEntityId ?? refundEntityId ?? disputeEntityId;
  if (!fallbackId) return null;
  return { key: `${event}:${fallbackId}`, paymentId: paymentEntityId };
}