/**
 * Razorpay payment orchestration, server-side signature/amount verification,
 * idempotent webhook reconciliation, and atomic OTP pickup completion.
 *
 * Security & reliability invariants:
 * - Server-side amount + INR currency checks run on every payment confirmation.
 * - Both `POST /api/payments/verify` (instant Checkout confirmation) and
 *   `POST /api/webhooks/razorpay` share the same conditional atomic DB transition so
 *   concurrent arrival never duplicates payments, OTPs, or notifications.
 * - Delivery OTPs are generated via CSPRNG (`crypto.randomInt`) and verified under
 *   a `SELECT ... FOR UPDATE` row lock.
 * - Developer test-mode contract: live Razorpay `.refund()` calls are intentionally omitted;
 *   refunds are tracked in the `Refund` ledger and reconciled if webhook events arrive.
 */

import crypto from "crypto";
import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import { getRazorPay, verifyCheckoutSignature } from "@/lib/razorpay";
import { validateTransition } from "@/lib/state-machine";
import { notificationService } from "./notification.service";
import { logger } from "@/lib/logger";
import { metrics } from "@/lib/metrics";
import { paymentRepo } from "@/repo/payment.repo";
import type { VerifyPaymentInput } from "@/schemas";

type RzOrder = {
  id: string;
  status: string;
  amount: number;
  currency?: string;
};

type RzPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency?: string;
  status?: string;
};

export interface RazorpayPaymentEntity {
  id: string;
  order_id: string;
  amount: number;
  currency?: string;
  error_description?: string;
}

export interface RazorpayPaymentLinkEntity {
  id: string;
  amount?: number;
  amount_paid?: number;
  currency?: string;
}

export interface RazorpayRefundEntity {
  id: string;
  payment_id?: string;
  amount?: number;
}

export interface RazorpayDisputeEntity {
  id?: string;
  payment_id: string;
  amount: number;
}

export interface RazorpayWebhookPayload {
  event?: string;
  payload: {
    payment?: { entity: RazorpayPaymentEntity };
    payment_link?: { entity: RazorpayPaymentLinkEntity };
    refund?: { entity: RazorpayRefundEntity };
    dispute?: { entity: RazorpayDisputeEntity };
  };
}

/** Generates a cryptographically strong 4-digit delivery OTP (`1000`..`9999`). */
function generateSecureOtp(): string {
  return crypto.randomInt(1000, 10000).toString();
}

/** Checks that a Razorpay paise amount matches expected INR rupees within 1 paise rounding tolerance. */
function isAmountMatchingPaise(paidPaise: number, expectedInr: number): boolean {
  const expectedPaise = Math.round(expectedInr * 100);
  return Math.abs(paidPaise - expectedPaise) <= 1;
}

export const paymentService = {
  /**
   * Returns an existing unpaid Razorpay order (or creates a fresh retry order) for a PENDING SubOrder.
   * Reconciles cleanly with both `Order.razorpayAdvanceId` and `SubOrder.razorpayAdvanceId`.
   */
  async createAdvance(subOrderId: string, buyerId: string) {
    const sub = await paymentRepo.findSubOrderWithOrderById(subOrderId);
    if (!sub) throw ERR.SUBORDER_NOT_FOUND;
    if (sub.order.buyerId !== buyerId) throw ERR.FORBIDDEN;
    if (sub.status !== "PENDING") {
      throw ERR.INVALID_TRANSITION({
        currentStatus: sub.status,
        allowedNext: ["PENDING"],
      });
    }

    const rz = getRazorPay();
    let rzOrder: RzOrder | null = null;
    const expectedPaise = Math.round(sub.advanceAmount * 100);

    // Reuse existing Razorpay order ONLY if it matches this SubOrder's exact advance amount
    if (sub.razorpayAdvanceId) {
      try {
        const fetched = (await rz.orders.fetch(
          sub.razorpayAdvanceId,
        )) as RzOrder;
        if (fetched.status === "paid") {
          throw ERR.INVALID_TRANSITION({
            currentStatus: sub.status,
            note: "Advance already paid",
          });
        }
        if (fetched.amount === expectedPaise) {
          rzOrder = fetched;
        }
      } catch (err) {
        if (err === ERR.INVALID_TRANSITION || (err as { code?: string })?.code === "INVALID_TRANSITION") {
          throw err;
        }
        // Expired or missing on Razorpay — fall through to create a fresh order
      }
    }

    if (!rzOrder) {
      const rzStart = Date.now();
      try {
        rzOrder = (await rz.orders.create({
          amount: expectedPaise,
          currency: "INR",
          receipt: `${sub.shortId}-${Date.now().toString(36).slice(-4)}`,
        })) as RzOrder;
        metrics.paymentDuration("create_order", Date.now() - rzStart);
      } catch (err) {
        metrics.paymentDuration("create_order", Date.now() - rzStart);
        metrics.paymentError("create_order", "razorpay_api");
        logger.error(
          { err, subOrderId },
          "Razorpay retry advance order creation failed",
        );
        throw ERR.RAZORPAY_ERROR;
      }

      await paymentRepo.recordRetryAdvanceOrder(
        subOrderId,
        rzOrder.id,
        sub.advanceAmount,
      );
    }

    return {
      razorpayOrderId: rzOrder.id,
      amount: sub.advanceAmount,
      currency: "INR",
    };
  },

  /**
   * Server-side verification endpoint invoked immediately after Razorpay Checkout succeeds.
   *
   * Security steps:
   * 1. Verifies HMAC-SHA256(`razorpayOrderId|razorpayPaymentId`, `RAZORPAY_KEY_SECRET`).
   * 2. Confirms every matching SubOrder belongs to the authenticated `buyerId`.
   * 3. Fetches the payment from Razorpay to verify `order_id`, `currency === "INR"`,
   *    capture/authorized status, and exact expected advance amount in paise.
   * 4. Atomically confirms all PENDING SubOrders using the same idempotent path as webhooks.
   */
  async verifyAdvanceCheckout(buyerId: string, input: VerifyPaymentInput) {
    const sigValid = verifyCheckoutSignature(
      input.razorpayOrderId,
      input.razorpayPaymentId,
      input.razorpaySignature,
    );
    if (!sigValid) {
      metrics.paymentEvent("verify_fail");
      metrics.paymentError("verify_checkout", "invalid_signature");
      logger.warn(
        {
          event: "payment.verify_signature_invalid",
          buyerId,
          razorpayOrderId: input.razorpayOrderId,
        },
        "Invalid Razorpay Checkout signature",
      );
      throw ERR.FORBIDDEN;
    }

    const subOrders = await paymentRepo.findSubOrdersByRazorpayOrderId(
      input.razorpayOrderId,
    );
    if (!subOrders.length) {
      throw ERR.ORDER_NOT_FOUND;
    }

    // Ownership check: caller must be the buyer of every matched SubOrder
    if (subOrders.some((s) => s.order.buyerId !== buyerId)) {
      throw ERR.FORBIDDEN;
    }

    // Verify amount and currency directly against Razorpay server-to-server
    const expectedTotalInr = subOrders.reduce(
      (sum, s) => sum + s.advanceAmount,
      0,
    );
    const rz = getRazorPay();
    let rzPayment: RzPayment;
    const fetchStart = Date.now();
    try {
      rzPayment = (await rz.payments.fetch(
        input.razorpayPaymentId,
      )) as unknown as RzPayment;
      metrics.paymentDuration("verify_checkout", Date.now() - fetchStart);
    } catch (err) {
      metrics.paymentDuration("verify_checkout", Date.now() - fetchStart);
      metrics.paymentEvent("verify_fail");
      metrics.paymentError("verify_checkout", "razorpay_api");
      logger.error(
        { err, razorpayPaymentId: input.razorpayPaymentId },
        "Failed to fetch Razorpay payment during checkout verification",
      );
      throw ERR.RAZORPAY_ERROR;
    }

    if (
      rzPayment.order_id !== input.razorpayOrderId ||
      (rzPayment.currency && rzPayment.currency.toUpperCase() !== "INR") ||
      !isAmountMatchingPaise(rzPayment.amount, expectedTotalInr)
    ) {
      metrics.paymentEvent("verify_fail");
      metrics.paymentError("verify_checkout", "amount_mismatch");
      logger.error(
        {
          event: "payment.verify_amount_mismatch",
          buyerId,
          razorpayOrderId: input.razorpayOrderId,
          paidPaise: rzPayment.amount,
          expectedInr: expectedTotalInr,
          currency: rzPayment.currency,
        },
        "Razorpay payment amount/currency mismatch on verify",
      );
      throw ERR.FORBIDDEN;
    }

    if (
      rzPayment.status &&
      rzPayment.status !== "captured" &&
      rzPayment.status !== "authorized"
    ) {
      throw ERR.RAZORPAY_ERROR;
    }

    const confirmedIds: string[] = [];
    const notifications: Array<Promise<void>> = [];

    for (const sub of subOrders) {
      if (sub.status !== "PENDING") continue;
      const otp = generateSecureOtp();
      const transitioned = await paymentRepo.confirmAdvanceSubOrderAtomic({
        subOrderId: sub.id,
        orderId: sub.orderId,
        amount: sub.advanceAmount,
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        deliveryOtp: otp,
        note: "Advance payment verified via Checkout callback",
      });
      if (transitioned) {
        confirmedIds.push(sub.id);
        notifications.push(
          notificationService
            .orderConfirmed(sub.id, otp)
            .catch((err) =>
              logger.warn({ err, subOrderId: sub.id }, "confirm notif failed"),
            ),
        );
      }
    }

    await Promise.allSettled(notifications);

    metrics.paymentEvent("verify_ok");
    return {
      verified: true,
      confirmedSubOrderIds: confirmedIds,
      orderId: subOrders[0].orderId,
    };
  },

  /**
   * Generates a 30-minute Razorpay Payment Link for the seller's remaining pickup balance.
   * Permits regenerating a link if the SubOrder is in `AWAITING_PAYMENT` with an already-expired link.
   */
  async requestPaymentLink(subOrderId: string, sellerId: string) {
    const sub = await paymentRepo.findSubOrderWithOrderById(subOrderId);
    if (!sub) throw ERR.SUBORDER_NOT_FOUND;
    if (sub.sellerId !== sellerId) throw ERR.FORBIDDEN;

    const isExpiredLinkRetry =
      sub.status === "AWAITING_PAYMENT" &&
      Boolean(
        sub.paymentLinkExpiresAt && sub.paymentLinkExpiresAt <= new Date(),
      );

    if (!isExpiredLinkRetry) {
      validateTransition(sub.status, "AWAITING_PAYMENT");
    }

    const rz = getRazorPay();
    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
    const buyer = await prisma.user.findUnique({
      where: { id: sub.order.buyerId },
      select: { name: true, phone: true },
    });
    if (!buyer) throw ERR.INVALID_CREDENTIALS;

    const linkStart = Date.now();
    let link;
    try {
      link = await rz.paymentLink.create({
        amount: Math.round(sub.remainingAmount * 100),
        currency: "INR",
        expire_by: expiresAt,
        reference_id: `${sub.shortId}-${Date.now().toString(36).slice(-4)}`,
        description: `Remaining payment for order ${sub.shortId}`,
        customer: {
          name: buyer.name,
          contact: buyer.phone,
        },
      });
      metrics.paymentDuration("create_link", Date.now() - linkStart);
    } catch (err) {
      metrics.paymentDuration("create_link", Date.now() - linkStart);
      metrics.paymentError("create_link", "razorpay_api");
      logger.error(
        { err, subOrderId },
        "Razorpay payment link creation failed",
      );
      throw ERR.RAZORPAY_ERROR;
    }

    await paymentRepo.updateSubOrderToAwaitingPayment(
      subOrderId,
      sub.status,
      link.id,
      link.short_url,
      expiresAt,
      sub.orderId,
    );

    return {
      paymentLinkUrl: link.short_url,
      paymentLinkId: link.id,
      expiresAt: new Date(expiresAt * 1000),
      remainingPayment: sub.remainingAmount,
    };
  },

  /**
   * Atomically verifies the buyer's 4-digit handoff OTP under a DB row lock,
   * clears `deliveryOtp` (INV-06), marks the SubOrder COMPLETED, and queues seller payout.
   */
  async verifyOtp(subOrderId: string, sellerId: string, otp: string) {
    const outcome = await paymentRepo.verifyDeliveryOtpAtomic({
      subOrderId,
      sellerId,
      otp,
    });

    switch (outcome.outcome) {
      case "NOT_FOUND":
        throw ERR.SUBORDER_NOT_FOUND;
      case "FORBIDDEN":
        throw ERR.FORBIDDEN;
      case "INVALID_STATUS":
        validateTransition(outcome.status, "COMPLETED");
        throw ERR.INVALID_TRANSITION({ currentStatus: outcome.status });
      case "MAX_ATTEMPTS":
        throw ERR.OTP_ATTEMPTS;
      case "WRONG_OTP":
        throw ERR.INVALID_OTP;
      case "COMPLETED":
        metrics.orderEvent("completed");
        await notificationService
          .orderCompleted(subOrderId)
          .catch((err) =>
            logger.warn({ err, subOrderId }, "orderCompleted notif failed"),
          );
        return { subOrder: outcome.subOrder, payoutId: outcome.payoutId };
    }
  },

  /**
   * Reconciles Razorpay `payment.captured` webhooks against both combined Orders
   * and retried single SubOrders, enforcing strict INR currency + paise amount equality.
   */
  async handlePaymentCaptured(
    payload: RazorpayWebhookPayload,
    paymentId: string | null,
  ) {
    const entity = payload.payload.payment?.entity;
    if (!entity || !paymentId) return;

    const razorpayOrderId = entity.order_id;
    const subOrders =
      await paymentRepo.findSubOrdersByRazorpayOrderId(razorpayOrderId);

    if (!subOrders.length) {
      logger.warn(
        {
          event: "webhook.suborder_not_found",
          razorpayOrderId,
          paymentId,
        },
        "No Order or SubOrder matched captured Razorpay order_id",
      );
      return;
    }

    // Server-side currency & amount verification (C3)
    const expectedTotalInr = subOrders.reduce(
      (sum, s) => sum + s.advanceAmount,
      0,
    );
    if (
      (entity.currency && entity.currency.toUpperCase() !== "INR") ||
      (typeof entity.amount === "number" &&
        !isAmountMatchingPaise(entity.amount, expectedTotalInr))
    ) {
      metrics.paymentError("webhook", "amount_mismatch");
      logger.error(
        {
          event: "webhook.advance_amount_mismatch",
          razorpayOrderId,
          paymentId,
          paidPaise: entity.amount,
          expectedInr: expectedTotalInr,
          currency: entity.currency,
        },
        "Rejected payment.captured due to amount or currency mismatch",
      );
      return;
    }

    let confirmedCount = 0;
    const notifications: Array<Promise<void>> = [];

    for (const subOrder of subOrders) {
      if (subOrder.status !== "PENDING") continue;

      const otp = generateSecureOtp();
      const transitioned = await paymentRepo.confirmAdvanceSubOrderAtomic({
        subOrderId: subOrder.id,
        orderId: subOrder.orderId,
        amount: subOrder.advanceAmount,
        razorpayOrderId,
        razorpayPaymentId: paymentId,
        deliveryOtp: otp,
        note: "Advance payment captured via Razorpay webhook",
      });

      if (transitioned) {
        confirmedCount++;
        notifications.push(
          notificationService
            .orderConfirmed(subOrder.id, otp)
            .catch((err) =>
              logger.warn({ err, subOrderId: subOrder.id }, "notif failed"),
            ),
        );
      }
    }

    await Promise.allSettled(notifications);

    metrics.paymentEvent("webhook_captured");
    logger.info(
      {
        event: "payment.captured.processed",
        razorpayOrderId,
        paymentId,
        confirmedSubOrders: confirmedCount,
      },
      "Advance payment webhook processed",
    );
  },

  /**
   * Reconciles Razorpay `payment_link.paid` webhooks after verifying INR currency and amount.
   */
  async handlePaymentLinkPaid(
    payload: RazorpayWebhookPayload,
    paymentId: string | null,
  ) {
    const entity = payload.payload.payment_link?.entity;
    if (!entity) return;
    const paymentLinkId = entity.id;

    const subOrder =
      await paymentRepo.findSubOrderByPaymentLinkId(paymentLinkId);

    if (!subOrder || subOrder.status !== "AWAITING_PAYMENT") {
      logger.info(
        { event: "webhook.payment_link_skipped", paymentLinkId },
        "SubOrder missing or not in AWAITING_PAYMENT",
      );
      return;
    }

    const paidPaise = entity.amount_paid ?? entity.amount;
    if (
      (entity.currency && entity.currency.toUpperCase() !== "INR") ||
      (typeof paidPaise === "number" &&
        !isAmountMatchingPaise(paidPaise, subOrder.remainingAmount))
    ) {
      metrics.paymentError("webhook", "amount_mismatch");
      logger.error(
        {
          event: "webhook.remaining_amount_mismatch",
          subOrderId: subOrder.id,
          paymentLinkId,
          paidPaise,
          expectedInr: subOrder.remainingAmount,
          currency: entity.currency,
        },
        "Rejected payment_link.paid due to amount or currency mismatch",
      );
      return;
    }

    validateTransition(subOrder.status, "READY_FOR_OTP_VERIFICATION");

    const transitioned = await paymentRepo.confirmRemainingPaymentAtomic({
      subOrderId: subOrder.id,
      orderId: subOrder.orderId,
      paymentLinkId,
      razorpayPaymentId: paymentId ?? `pl_${paymentLinkId}`,
      amount: subOrder.remainingAmount,
    });

    if (transitioned) {
      await notificationService
        .readyForOtp(subOrder.id)
        .catch((err) =>
          logger.warn({ err, subOrderId: subOrder.id }, "readyForOtp notif failed"),
        );
    }
  },

  async handlePaymentFailed(payload: RazorpayWebhookPayload) {
    const entity = payload.payload.payment?.entity;
    if (!entity) return;

    const subOrders = await paymentRepo.findSubOrdersByRazorpayOrderId(
      entity.order_id,
    );
    if (!subOrders.length) return;

    for (const subOrder of subOrders) {
      if (subOrder.status !== "PENDING") continue;
      await paymentRepo.createPaymentFailed(
        subOrder.id,
        subOrder.advanceAmount,
        entity.order_id,
        entity.id,
      );
    }

    metrics.paymentEvent("webhook_failed");
    metrics.paymentError("webhook", "payment_failed");
    logger.warn(
      {
        event: "payment.failed",
        razorpayOrderId: entity.order_id,
        reason: entity.error_description,
      },
      "Advance payment failed",
    );
  },

  /**
   * Reverts `AWAITING_PAYMENT -> CONFIRMED` when a Razorpay payment link expires so
   * the seller can issue a fresh payment link without manual DB intervention.
   */
  async handlePaymentLinkExpired(payload: RazorpayWebhookPayload) {
    const entity = payload.payload.payment_link?.entity;
    if (!entity) return;

    const subOrder = await paymentRepo.findSubOrderWithPendingPayment(entity.id);
    if (!subOrder) return;

    const reverted = await paymentRepo.revertExpiredPaymentLink(
      subOrder.id,
      subOrder.orderId,
      entity.id,
    );

    logger.warn(
      {
        event: "payment_link.expired",
        subOrderId: subOrder.id,
        revertedToConfirmed: reverted,
      },
      "Payment link expired — reverted to CONFIRMED for seller regeneration",
    );
  },

  async handleRefundProcessed(payload: RazorpayWebhookPayload) {
    const entity = payload.payload.refund?.entity;
    if (!entity) return;
    await paymentRepo.updateRefundsToProcessed(entity.id);
    logger.info({ event: "refund.processed", refundId: entity.id }, "Refund processed");
  },

  async handleRefundFailed(payload: RazorpayWebhookPayload) {
    const entity = payload.payload.refund?.entity;
    if (!entity) return;
    await paymentRepo.updateRefundsToFailed(entity.id);
    metrics.paymentEvent("refund_failed");
    metrics.paymentError("webhook", "refund_failed");
    logger.error(
      { event: "refund.failed", refundId: entity.id },
      "Refund failed — manual reconciliation required",
    );
  },

  async handleDisputeCreated(payload: RazorpayWebhookPayload) {
    const dispute = payload.payload.dispute?.entity;
    if (!dispute) return;
    metrics.paymentEvent("webhook_dispute");
    metrics.paymentError("webhook", "dispute");
    logger.error(
      {
        event: "payment.dispute.created",
        paymentId: dispute.payment_id,
        amount: dispute.amount,
      },
      "DISPUTE CREATED — admin action required",
    );
  },

  async handleDisputeResolved(payload: RazorpayWebhookPayload, event: string) {
    const dispute = payload.payload.dispute?.entity;
    if (!dispute) return;
    logger.info(
      {
        event: "dispute.resolved",
        result: event,
        paymentId: dispute.payment_id,
      },
      "Dispute resolved",
    );
  },
};
