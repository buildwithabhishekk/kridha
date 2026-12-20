/**
 * Unit tests for Razorpay cryptographic verification and webhook idempotency key extraction.
 */

import crypto from "crypto";
import {
  extractWebhookIdempotencyKey,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "@/lib/razorpay";

describe("Razorpay signature verification (src/lib/razorpay.ts)", () => {
  const secret = "rzp_test_webhook_secret_12345";

  it("accepts a valid webhook HMAC-SHA256 signature", () => {
    const rawBody = JSON.stringify({ event: "payment.captured", payload: {} });
    const sig = crypto
      .createHmac("sha256", secret)
      .update(rawBody, "utf8")
      .digest("hex");

    expect(verifyWebhookSignature(rawBody, sig, secret)).toBe(true);
  });

  it("safely rejects missing, empty, or wrong-length webhook signatures without throwing RangeError", () => {
    const rawBody = '{"event":"payment.captured"}';
    expect(verifyWebhookSignature(rawBody, "", secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, null, secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, "short_sig", secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, "a".repeat(64), secret)).toBe(false);
  });

  it("verifies valid Razorpay Checkout order|payment signatures and rejects tampering", () => {
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";
    const sig = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`, "utf8")
      .digest("hex");

    expect(verifyCheckoutSignature(orderId, paymentId, sig, secret)).toBe(true);
    expect(verifyCheckoutSignature(orderId, "pay_TAMPERED", sig, secret)).toBe(
      false,
    );
    expect(verifyCheckoutSignature(orderId, paymentId, "bad", secret)).toBe(
      false,
    );
  });
});

describe("extractWebhookIdempotencyKey", () => {
  it("uses raw payment ID for payment.captured (preserving integration test contract)", () => {
    const res = extractWebhookIdempotencyKey("payment.captured", {
      payload: { payment: { entity: { id: "pay_123", order_id: "order_1" } } },
    });
    expect(res).toEqual({ key: "pay_123", paymentId: "pay_123" });
  });

  it("namespaces non-capture events so payment.failed, payment_link.*, refund.*, and dispute.* never collide or drop", () => {
    expect(
      extractWebhookIdempotencyKey("payment.failed", {
        payload: { payment: { entity: { id: "pay_123" } } },
      }),
    ).toEqual({ key: "payment.failed:pay_123", paymentId: "pay_123" });

    expect(
      extractWebhookIdempotencyKey("payment_link.paid", {
        payload: {
          payment: { entity: { id: "pay_999" } },
          payment_link: { entity: { id: "plink_1" } },
        },
      }),
    ).toEqual({ key: "payment_link.paid:pay_999", paymentId: "pay_999" });

    expect(
      extractWebhookIdempotencyKey("payment_link.expired", {
        payload: { payment_link: { entity: { id: "plink_1" } } },
      }),
    ).toEqual({ key: "payment_link.expired:plink_1", paymentId: null });

    expect(
      extractWebhookIdempotencyKey("refund.processed", {
        payload: { refund: { entity: { id: "rfnd_55" } } },
      }),
    ).toEqual({ key: "refund.processed:rfnd_55", paymentId: null });

    expect(
      extractWebhookIdempotencyKey("payment.dispute.created", {
        payload: { dispute: { entity: { id: "disp_1", payment_id: "pay_123" } } },
      }),
    ).toEqual({ key: "payment.dispute.created:disp_1", paymentId: null });
  });

  it("returns null for unstructured payloads with no entity ID", () => {
    expect(extractWebhookIdempotencyKey("unknown.event", {})).toBeNull();
  });
});
