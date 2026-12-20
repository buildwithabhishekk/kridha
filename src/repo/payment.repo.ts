/**
 * Persistence layer for advance/remaining payments, payment links, OTP handoff,
 * and idempotent webhook reconciliation.
 *
 * Concurrency invariants:
 * - Advance confirmation (`confirmAdvanceSubOrderAtomic`) and remaining confirmation
 *   (`confirmRemainingPaymentAtomic`) use conditional `updateMany({ where: { id, status } })`
 *   so dual-path confirmation (`POST /api/payments/verify` + `POST /api/webhooks/razorpay`)
 *   can race safely without duplicating `Payment` rows, OTPs, or `OrderStatusHistory`.
 * - `WebhookLog` ownership lives strictly in the webhook entrypoint (never double-inserted here).
 */

import { Prisma, OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/db";

export const paymentRepo = {
  async findSubOrderWithOrderById(id: string) {
    return prisma.subOrder.findUnique({
      where: { id },
      include: { order: true, payments: true },
    });
  },

  /**
   * Finds all SubOrders associated with a Razorpay order ID — matching either a combined
   * checkout (`Order.razorpayAdvanceId`) OR a single-SubOrder retry (`SubOrder.razorpayAdvanceId`).
   */
  async findSubOrdersByRazorpayOrderId(razorpayOrderId: string) {
    return prisma.subOrder.findMany({
      where: {
        OR: [
          { razorpayAdvanceId: razorpayOrderId },
          { order: { razorpayAdvanceId: razorpayOrderId } },
        ],
      },
      include: {
        order: {
          select: {
            id: true,
            buyerId: true,
            advanceAmount: true,
            razorpayAdvanceId: true,
          },
        },
      },
    });
  },

  /**
   * Persists a freshly minted retry Razorpay order ID on `SubOrder` and inserts a
   * `CREATED` advance payment attempt row atomically.
   */
  async recordRetryAdvanceOrder(
    subOrderId: string,
    razorpayOrderId: string,
    amount: number,
  ) {
    await prisma.$transaction([
      prisma.subOrder.update({
        where: { id: subOrderId },
        data: { razorpayAdvanceId: razorpayOrderId },
      }),
      prisma.payment.create({
        data: {
          subOrderId,
          type: "ADVANCE",
          status: "CREATED",
          amount,
          razorpayOrderId,
        },
      }),
    ]);
  },

  /**
   * Transitions a SubOrder to `AWAITING_PAYMENT` (from `CONFIRMED`, or refreshes an
   * expired link already in `AWAITING_PAYMENT`) and logs status history when transitioning.
   */
  async updateSubOrderToAwaitingPayment(
    id: string,
    fromStatus: OrderStatus,
    paymentLinkId: string,
    paymentLinkUrl: string,
    expiresAtEpochSec: number,
    orderId: string,
  ) {
    await prisma.$transaction(async (tx) => {
      await tx.subOrder.update({
        where: { id },
        data: {
          status: "AWAITING_PAYMENT",
          paymentLinkId,
          paymentLinkUrl,
          paymentLinkExpiresAt: new Date(expiresAtEpochSec * 1000),
        },
      });

      if (fromStatus !== "AWAITING_PAYMENT") {
        await tx.orderStatusHistory.create({
          data: {
            subOrderId: id,
            orderId,
            fromStatus,
            toStatus: "AWAITING_PAYMENT",
            note: "Remaining payment link generated",
          },
        });
      }
    });
  },

  /**
   * Atomically transitions `PENDING -> CONFIRMED`, records the PAID advance `Payment`,
   * sets the CSPRNG `deliveryOtp`, and appends `OrderStatusHistory`.
   * Returns `true` only if this call performed the transition (`false` if already confirmed).
   */
  async confirmAdvanceSubOrderAtomic(params: {
    subOrderId: string;
    orderId: string;
    amount: number;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    deliveryOtp: string;
    note: string;
  }): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.subOrder.updateMany({
        where: { id: params.subOrderId, status: "PENDING" },
        data: {
          status: "CONFIRMED",
          deliveryOtp: params.deliveryOtp,
          razorpayAdvanceId: params.razorpayOrderId,
        },
      });

      if (updated.count === 0) return false;

      // Update matching CREATED advance attempt if present; otherwise insert PAID record
      const existingAttempt = await tx.payment.findFirst({
        where: {
          subOrderId: params.subOrderId,
          type: "ADVANCE",
          razorpayOrderId: params.razorpayOrderId,
        },
        select: { id: true },
      });

      if (existingAttempt) {
        await tx.payment.update({
          where: { id: existingAttempt.id },
          data: {
            status: "PAID",
            amount: params.amount,
            razorpayPaymentId: params.razorpayPaymentId,
          },
        });
      } else {
        await tx.payment.create({
          data: {
            subOrderId: params.subOrderId,
            type: "ADVANCE",
            status: "PAID",
            amount: params.amount,
            razorpayOrderId: params.razorpayOrderId,
            razorpayPaymentId: params.razorpayPaymentId,
          },
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          subOrderId: params.subOrderId,
          orderId: params.orderId,
          fromStatus: "PENDING",
          toStatus: "CONFIRMED",
          note: params.note,
        },
      });

      return true;
    });
  },

  async findSubOrderByPaymentLinkId(paymentLinkId: string) {
    return prisma.subOrder.findFirst({
      where: { paymentLinkId },
    });
  },

  /**
   * Atomically transitions `AWAITING_PAYMENT -> READY_FOR_OTP_VERIFICATION` and records
   * the PAID remaining `Payment` row (without duplicating `WebhookLog`).
   * Returns `true` if transitioned, `false` if already processed concurrently.
   */
  async confirmRemainingPaymentAtomic(params: {
    subOrderId: string;
    orderId: string;
    paymentLinkId: string;
    razorpayPaymentId: string;
    amount: number;
  }): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.subOrder.updateMany({
        where: {
          id: params.subOrderId,
          status: "AWAITING_PAYMENT",
          paymentLinkId: params.paymentLinkId,
        },
        data: { status: "READY_FOR_OTP_VERIFICATION" },
      });

      if (updated.count === 0) return false;

      await tx.payment.create({
        data: {
          subOrderId: params.subOrderId,
          type: "REMAINING",
          status: "PAID",
          amount: params.amount,
          razorpayOrderId: params.paymentLinkId,
          razorpayPaymentId: params.razorpayPaymentId,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          subOrderId: params.subOrderId,
          orderId: params.orderId,
          fromStatus: "AWAITING_PAYMENT",
          toStatus: "READY_FOR_OTP_VERIFICATION",
          note: "Remaining payment received via Razorpay payment link",
        },
      });

      return true;
    });
  },

  /**
   * Reverts an expired payment link (`AWAITING_PAYMENT -> CONFIRMED`) and clears the dead link
   * metadata so the seller can regenerate a fresh link cleanly.
   */
  async revertExpiredPaymentLink(subOrderId: string, orderId: string, paymentLinkId: string) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.subOrder.updateMany({
        where: {
          id: subOrderId,
          status: "AWAITING_PAYMENT",
          paymentLinkId,
        },
        data: {
          status: "CONFIRMED",
          paymentLinkId: null,
          paymentLinkUrl: null,
          paymentLinkExpiresAt: null,
        },
      });

      if (updated.count === 0) return false;

      await tx.orderStatusHistory.create({
        data: {
          subOrderId,
          orderId,
          fromStatus: "AWAITING_PAYMENT",
          toStatus: "CONFIRMED",
          note: "Payment link expired — seller may generate a new link",
        },
      });

      return true;
    });
  },

  /**
   * Atomically locks the SubOrder row (`SELECT ... FOR UPDATE`), validates OTP attempts,
   * and either increments failures (marking DISPUTED at 3) or completes the SubOrder + creates Payout.
   */
  async verifyDeliveryOtpAtomic(params: {
    subOrderId: string;
    sellerId: string;
    otp: string;
  }): Promise<
    | { outcome: "NOT_FOUND" }
    | { outcome: "FORBIDDEN" }
    | { outcome: "INVALID_STATUS"; status: OrderStatus }
    | { outcome: "MAX_ATTEMPTS" }
    | { outcome: "WRONG_OTP"; disputed: boolean }
    | {
        outcome: "COMPLETED";
        subOrder: { id: string; shortId: string; status: OrderStatus };
        payoutId: string;
      }
  > {
    return prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<
        Array<{
          id: string;
          shortId: string;
          orderId: string;
          sellerId: string;
          status: OrderStatus;
          deliveryOtp: string | null;
          otpAttempts: number;
          totalAmount: number;
          platformFee: number;
        }>
      >(
        Prisma.sql`
          SELECT "id", "shortId", "orderId", "sellerId", "status",
                 "deliveryOtp", "otpAttempts", "totalAmount", "platformFee"
          FROM "SubOrder"
          WHERE "id" = ${params.subOrderId}
          FOR UPDATE
        `,
      );

      if (!locked) return { outcome: "NOT_FOUND" };
      if (locked.sellerId !== params.sellerId) return { outcome: "FORBIDDEN" };
      if (locked.status !== "READY_FOR_OTP_VERIFICATION") {
        return { outcome: "INVALID_STATUS", status: locked.status };
      }
      if (locked.otpAttempts >= 3) {
        return { outcome: "MAX_ATTEMPTS" };
      }

      if (!locked.deliveryOtp || locked.deliveryOtp !== params.otp) {
        const nextAttempts = locked.otpAttempts + 1;
        if (nextAttempts >= 3) {
          await tx.subOrder.update({
            where: { id: locked.id },
            data: { otpAttempts: nextAttempts, status: "DISPUTED" },
          });
          await tx.orderStatusHistory.create({
            data: {
              subOrderId: locked.id,
              orderId: locked.orderId,
              fromStatus: "READY_FOR_OTP_VERIFICATION",
              toStatus: "DISPUTED",
              note: "Max OTP attempts exceeded",
            },
          });
          return { outcome: "WRONG_OTP", disputed: true };
        }

        await tx.subOrder.update({
          where: { id: locked.id },
          data: { otpAttempts: nextAttempts },
        });
        return { outcome: "WRONG_OTP", disputed: false };
      }

      const payoutAmount =
        Math.round((locked.totalAmount - locked.platformFee + Number.EPSILON) * 100) /
        100;

      const updatedSub = await tx.subOrder.update({
        where: { id: locked.id },
        data: {
          status: "COMPLETED",
          deliveryOtp: null, // INV-06: clear OTP immediately upon verification
          otpVerifiedAt: new Date(),
        },
        select: { id: true, shortId: true, status: true },
      });

      const payout = await tx.payout.create({
        data: {
          subOrderId: locked.id,
          sellerId: params.sellerId,
          amount: payoutAmount,
          status: "PENDING",
        },
        select: { id: true },
      });

      await tx.orderStatusHistory.create({
        data: {
          subOrderId: locked.id,
          orderId: locked.orderId,
          fromStatus: "READY_FOR_OTP_VERIFICATION",
          toStatus: "COMPLETED",
          changedById: params.sellerId,
          note: "Delivery OTP verified at pickup",
        },
      });

      return {
        outcome: "COMPLETED",
        subOrder: updatedSub,
        payoutId: payout.id,
      };
    });
  },

  async createPaymentFailed(
    subOrderId: string,
    amount: number,
    razorpayOrderId: string,
    razorpayPaymentId: string,
  ) {
    await prisma.payment.create({
      data: {
        subOrderId,
        type: "ADVANCE",
        status: "FAILED",
        amount,
        razorpayOrderId,
        razorpayPaymentId,
      },
    });
  },

  async findSubOrderWithPendingPayment(paymentLinkId: string) {
    return prisma.subOrder.findFirst({
      where: { paymentLinkId, status: "AWAITING_PAYMENT" },
    });
  },

  async updateRefundsToProcessed(razorpayRefundId: string) {
    await prisma.refund.updateMany({
      where: { razorpayRefundId },
      data: { status: "PROCESSED" },
    });
  },

  async updateRefundsToFailed(razorpayRefundId: string) {
    await prisma.refund.updateMany({
      where: { razorpayRefundId },
      data: { status: "FAILED" },
    });
  },
};
