/**
 * Lazy and scheduled order expiry + no-show enforcement helpers.
 *
 * Invariants:
 * - Every expiry transition uses a conditional `updateMany({ where: { id, status } })`
 *   inside a transaction and checks `updated.count === 1` BEFORE incrementing product stock.
 *   This prevents double stock-restoration if cron and lazy expiry run concurrently.
 * - Stock caches are invalidated after DB commits succeed.
 */

import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { cacheInvalidate } from "@/lib/redis";
import { notificationService } from "@/services/notification.service";

const PENDING_HOLD_TIMEOUT_MS = 15 * 60_000;

/**
 * Atomically cancels a single expired PENDING SubOrder and restores its reserved stock.
 * Returns true if this call actually transitioned the row (false if another worker won).
 */
async function expireSinglePendingSubOrder(sub: {
  id: string;
  orderId: string;
  orderItems: Array<{ productId: string; quantity: number }>;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.subOrder.updateMany({
      where: { id: sub.id, status: "PENDING" },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: "Auto-expired: payment timeout",
      },
    });

    // Another concurrent worker or payment webhook already transitioned this SubOrder
    if (updated.count === 0) return false;

    await tx.orderStatusHistory.create({
      data: {
        subOrderId: sub.id,
        orderId: sub.orderId,
        fromStatus: "PENDING",
        toStatus: "CANCELLED",
        note: "Auto-expired: advance not paid within 15 minutes",
      },
    });

    for (const item of sub.orderItems) {
      await tx.product.update({
        where: { id: item.productId },
        data: { available: { increment: item.quantity } },
      });
    }

    return true;
  });
}

/**
 * Releases expired PENDING holds blocking a specific product (called before checkout/add-to-cart).
 */
export async function releaseExpiredHoldsForProduct(
  productId: string,
): Promise<number> {
  if (!productId) return 0;
  const cutoff = new Date(Date.now() - PENDING_HOLD_TIMEOUT_MS);

  const stale = await prisma.subOrder.findMany({
    where: {
      status: "PENDING",
      createdAt: { lt: cutoff },
      payments: { none: { status: "PAID" } },
      orderItems: { some: { productId } },
    },
    select: {
      id: true,
      orderId: true,
      orderItems: { select: { productId: true, quantity: true } },
    },
  });

  if (!stale.length) return 0;

  let expiredCount = 0;
  const affectedProductIds = new Set<string>();

  for (const sub of stale) {
    try {
      const transitioned = await expireSinglePendingSubOrder(sub);
      if (transitioned) {
        expiredCount++;
        for (const oi of sub.orderItems) affectedProductIds.add(oi.productId);
      }
    } catch (err) {
      logger.warn({ err, subOrderId: sub.id }, "product-level expiry failed");
    }
  }

  if (affectedProductIds.size > 0) {
    await Promise.all(
      [...affectedProductIds].map((id) => cacheInvalidate.product(id, "")),
    );
  }

  return expiredCount;
}

/**
 * Releases all expired unpaid PENDING SubOrders platform-wide (called by cron).
 */
export async function releaseAllExpiredPendingOrders(): Promise<number> {
  const cutoff = new Date(Date.now() - PENDING_HOLD_TIMEOUT_MS);

  const stale = await prisma.subOrder.findMany({
    where: {
      status: "PENDING",
      createdAt: { lt: cutoff },
      payments: { none: { status: "PAID" } },
    },
    select: {
      id: true,
      orderId: true,
      orderItems: { select: { productId: true, quantity: true } },
    },
  });

  if (!stale.length) return 0;

  let expiredCount = 0;
  const affectedProductIds = new Set<string>();

  for (const sub of stale) {
    try {
      const transitioned = await expireSinglePendingSubOrder(sub);
      if (transitioned) {
        expiredCount++;
        for (const oi of sub.orderItems) affectedProductIds.add(oi.productId);
      }
    } catch (err) {
      logger.warn({ err, subOrderId: sub.id }, "batch pending expiry failed");
    }
  }

  if (affectedProductIds.size > 0) {
    await Promise.all(
      [...affectedProductIds].map((id) => cacheInvalidate.product(id, "")),
    );
  }

  return expiredCount;
}

/**
 * Enforces buyer no-show penalties on CONFIRMED orders whose `pickupDeadline` has passed.
 *
 * Side effects per no-show SubOrder:
 * - Transitions `CONFIRMED → CANCELLED` with `cancelledBy: "CRON"` and `noShowMarkedAt`
 *   so `/api/cron/transfer-advances` transfers the forfeited advance to the seller.
 * - Restores reserved `Product.available` stock.
 * - Increments buyer `noShowCount`, deducts `noShowPenalty` & `reliabilityDecrement`,
 *   and flags the buyer (`isFlagged = true`) at 3+ no-shows.
 */
export async function expirePastDeadlineNoShows(): Promise<number> {
  const now = new Date();
  const cfg = await prisma.platformConfig.findUnique({
    where: { id: "singleton" },
  });
  const penalty = cfg?.noShowPenalty ?? 20;
  const reliabilityDec = cfg?.reliabilityDecrement ?? 15;

  const overdue = await prisma.subOrder.findMany({
    where: {
      status: "CONFIRMED",
      pickupDeadline: { lt: now },
    },
    select: {
      id: true,
      orderId: true,
      order: { select: { buyerId: true } },
      orderItems: { select: { productId: true, quantity: true } },
    },
  });

  if (!overdue.length) return 0;

  let noShowCount = 0;
  const affectedProductIds = new Set<string>();
  const notifiedBuyers: Array<{ buyerId: string; count: number }> = [];

  for (const sub of overdue) {
    try {
      const updatedNoShowCount = await prisma.$transaction(async (tx) => {
        const res = await tx.subOrder.updateMany({
          where: { id: sub.id, status: "CONFIRMED" },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            cancelledBy: "CRON",
            cancellationReason: "No-show: pickup deadline passed",
            noShowMarkedAt: now,
            penaltyApplied: true,
            penaltyAmount: penalty,
          },
        });

        if (res.count === 0) return null;

        await tx.orderStatusHistory.create({
          data: {
            subOrderId: sub.id,
            orderId: sub.orderId,
            fromStatus: "CONFIRMED",
            toStatus: "CANCELLED",
            note: "Auto-cancelled by cron: buyer no-show past pickup deadline",
          },
        });

        for (const item of sub.orderItems) {
          await tx.product.update({
            where: { id: item.productId },
            data: { available: { increment: item.quantity } },
          });
        }

        const buyer = await tx.user.update({
          where: { id: sub.order.buyerId },
          data: {
            noShowCount: { increment: 1 },
            creditBalance: { decrement: penalty },
            reliabilityScore: { decrement: reliabilityDec },
          },
          select: { id: true, noShowCount: true, reliabilityScore: true },
        });

        // Clamp reliabilityScore >= 0 and flag repeat no-shows (>= 3)
        if (buyer.noShowCount >= 3 || buyer.reliabilityScore < 0) {
          await tx.user.update({
            where: { id: buyer.id },
            data: {
              ...(buyer.noShowCount >= 3 ? { isFlagged: true } : {}),
              ...(buyer.reliabilityScore < 0 ? { reliabilityScore: 0 } : {}),
            },
          });
        }

        return buyer.noShowCount;
      });

      if (updatedNoShowCount !== null) {
        noShowCount++;
        for (const oi of sub.orderItems) affectedProductIds.add(oi.productId);
        notifiedBuyers.push({
          buyerId: sub.order.buyerId,
          count: updatedNoShowCount,
        });
      }
    } catch (err) {
      logger.warn({ err, subOrderId: sub.id }, "no-show expiry failed");
    }
  }

  if (affectedProductIds.size > 0) {
    await Promise.all(
      [...affectedProductIds].map((id) => cacheInvalidate.product(id, "")),
    );
  }

  await Promise.allSettled(
    notifiedBuyers.map((n) =>
      notificationService.noShowPenalty(n.buyerId, n.count),
    ),
  );

  return noShowCount;
}
