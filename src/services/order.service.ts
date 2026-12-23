/**
 * Core order lifecycle service: creation (with pessimistic row locking),
 * cart checkout conversion, and atomic cancellation with stock restoration.
 *
 * Key invariants:
 * - INV-01: Stock is locked via `SELECT ... FOR UPDATE` in deterministic `productId` order
 *   (deadlock-free) before decrementing `Product.available`.
 * - INV-13: Cancellation refund tier is computed strictly server-side from `pickupDeadline`,
 *   and ONLY when the advance payment was actually captured (`status === "CONFIRMED"`).
 * - Test-mode payment contract: Razorpay developer test accounts cannot invoke live
 *   `rz.payments.refund()`; eligible refunds are recorded as `Refund(status: INITIATED)`
 *   in the platform ledger for audit/reconciliation without calling Razorpay's refund API.
 */

import crypto from "crypto";
import { Prisma, OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import { applyDeal, calcUnitPrice, roundMoney } from "@/lib/pricing";
import { getRazorPay } from "@/lib/razorpay";
import { isCancellable, validateTransition } from "@/lib/state-machine";
import { calcRefundAmount } from "@/lib/refund";
import { GetOrdersInput } from "@/schemas";
import { orderRepo } from "@/repo/order.repo";
import {
  istDayOfWeek,
  istTimeToUTCDate,
  isTodayInIST,
  todayMidnightIST,
} from "@/lib/time";
import { logger } from "@/lib/logger";
import { metrics } from "@/lib/metrics";
import { cacheInvalidate } from "@/lib/redis";
import { releaseExpiredHoldsForProduct } from "@/lib/expiry";
import { notificationService } from "@/services/notification.service";

export interface CreateItem {
  productId: string;
  quantity: number;
  pickupWindowId: string;
  pickupDate: Date;
}

/** Generates a collision-resistant human-readable SubOrder shortId (e.g., KR-2026-A4F9C2). */
function generateShortId(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `KR-${year}-${suffix}`;
}

function validateOrderQuantity(
  quantity: number,
  product: {
    id: string;
    minOrderQuantity: number;
    maxOrderQuantity: number | null;
    unitIncrement: number;
  },
): void {
  if (quantity < product.minOrderQuantity) {
    throw ERR.INVALID_QUANTITY({
      productId: product.id,
      minOrderQuantity: product.minOrderQuantity,
      requested: quantity,
    });
  }
  if (
    product.maxOrderQuantity !== null &&
    quantity > product.maxOrderQuantity
  ) {
    throw ERR.INVALID_QUANTITY({
      productId: product.id,
      maxOrderQuantity: product.maxOrderQuantity,
      requested: quantity,
    });
  }
  if (product.unitIncrement > 0) {
    const steps = (quantity - product.minOrderQuantity) / product.unitIncrement;
    if (Math.abs(steps - Math.round(steps)) > 1e-6) {
      throw ERR.INVALID_QUANTITY({
        productId: product.id,
        unitIncrement: product.unitIncrement,
        requested: quantity,
      });
    }
  }
}

export const orderService = {
  async create(buyerId: string, items: CreateItem[], cartSessionId?: string) {
    const now = new Date();

    type EnrichedItem = CreateItem & {
      product: Prisma.ProductGetPayload<{
        include: {
          priceTiers: true;
          deals: true;
        };
      }>;
    };

    // Deduplicate product IDs so repeated products across windows don't false-fail length check
    const uniqueProductIds = [...new Set(items.map((i) => i.productId))];

    // Lazy-release any stale 15m unpaid holds on these products before locking stock
    await Promise.all(
      uniqueProductIds.map((id) =>
        releaseExpiredHoldsForProduct(id).catch((err) =>
          logger.warn({ err, productId: id }, "lazy hold release skipped"),
        ),
      ),
    );

    const products = await prisma.product.findMany({
      where: {
        id: { in: uniqueProductIds },
        productStatus: "ACTIVE",
        deletedAt: null,
      },
      include: {
        priceTiers: true,
        deals: {
          where: { status: "ACTIVE", expiresAt: { gt: now } },
          take: 1,
        },
      },
    });

    if (products.length !== uniqueProductIds.length) {
      throw ERR.PRODUCT_NOT_FOUND;
    }

    const productMap = new Map(products.map((p) => [p.id, p]));
    const enriched: EnrichedItem[] = items.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) throw ERR.PRODUCT_NOT_FOUND;
      // Prevent sellers from buying their own products
      if (product.sellerId === buyerId) throw ERR.FORBIDDEN;
      validateOrderQuantity(item.quantity, product);
      return { ...item, product };
    });

    const bySeller = new Map<string, EnrichedItem[]>();
    for (const item of enriched) {
      const arr = bySeller.get(item.product.sellerId) ?? [];
      arr.push(item);
      bySeller.set(item.product.sellerId, arr);
    }

    const sellerIds = [...bySeller.keys()];
    const sellers = await prisma.sellerProfile.findMany({
      where: { userId: { in: sellerIds } },
      select: { userId: true, profileStatus: true, bankVerified: true },
    });

    if (sellers.length !== sellerIds.length) {
      throw ERR.SELLER_NOT_VERIFIED;
    }
    for (const seller of sellers) {
      if (seller.profileStatus !== "VERIFIED") {
        throw ERR.SELLER_NOT_VERIFIED;
      }
    }

    // Validate EVERY referenced pickupWindow belongs to the item's seller and matches pickupDate
    const uniqueWindowIds = [...new Set(enriched.map((i) => i.pickupWindowId))];
    const windows = await prisma.pickupWindow.findMany({
      where: { id: { in: uniqueWindowIds }, deletedAt: null },
    });
    const windowMap = new Map(windows.map((w) => [w.id, w]));

    for (const item of enriched) {
      const win = windowMap.get(item.pickupWindowId);
      if (!win || win.sellerId !== item.product.sellerId) {
        throw ERR.WINDOW_UNAVAILABLE;
      }
      if (item.pickupDate < todayMidnightIST()) {
        throw ERR.INVALID_PICKUP_DATE;
      }
      if (!win.daysActive.includes(istDayOfWeek(item.pickupDate))) {
        throw ERR.INVALID_PICKUP_DATE;
      }
      if (isTodayInIST(item.pickupDate)) {
        const windowEnd = istTimeToUTCDate(win.endTime, item.pickupDate);
        if (now > windowEnd) {
          throw ERR.WINDOW_UNAVAILABLE;
        }
      }
    }

    const cfg = await prisma.platformConfig.findUniqueOrThrow({
      where: { id: "singleton" },
    });

    // 2. Atomic: lock products in deterministic sorted order (deadlock-free), decrement stock, create Order + SubOrders
    const result = await prisma.$transaction(async (tx) => {
      // Aggregate total requested qty per productId and acquire FOR UPDATE locks in sorted ID order
      const sortedProductIds = [...uniqueProductIds].sort();
      const lockedStock = new Map<string, number>();

      for (const productId of sortedProductIds) {
        const [locked] = await tx.$queryRaw<[{ available: number }]>(
          Prisma.sql`SELECT available FROM "Product" WHERE id = ${productId} FOR UPDATE`,
        );
        if (!locked) throw ERR.PRODUCT_NOT_FOUND;
        lockedStock.set(productId, locked.available);
      }

      // Verify aggregate demand per productId before mutating
      const demandByProduct = new Map<string, number>();
      for (const item of enriched) {
        demandByProduct.set(
          item.productId,
          (demandByProduct.get(item.productId) ?? 0) + item.quantity,
        );
      }

      for (const [productId, requested] of demandByProduct) {
        const available = lockedStock.get(productId) ?? 0;
        if (available < requested) {
          const prod = productMap.get(productId)!;
          metrics.orderEvent("stock_conflict");
          throw ERR.INSUFFICIENT_STOCK({
            productId,
            productName: prod.nameEn,
            requested,
            available,
          });
        }
      }

      for (const [productId, requested] of demandByProduct) {
        await tx.product.update({
          where: { id: productId },
          data: { available: { decrement: requested } },
        });
      }

      let grandTotal = 0;
      let grandFee = 0;
      let totalAdvance = 0;

      const subOrderData: Array<{
        sellerId: string;
        sellerTotal: number;
        fee: number;
        adv: number;
        remaining: number;
        pickupWindowId: string;
        pickupDate: Date;
        pickupDeadline: Date;
        lines: Array<{
          productId: string;
          quantity: number;
          unitPrice: number;
          subTotal: number;
        }>;
      }> = [];

      for (const [sellerId, sellerItems] of bySeller) {
        let sellerTotal = 0;
        const lines: (typeof subOrderData)[0]["lines"] = [];

        for (const item of sellerItems) {
          const basePrice = calcUnitPrice(
            item.quantity,
            item.product.priceTiers,
          );
          const activeDiscount = item.product.deals[0]?.discountPercent ?? null;
          const unitPrice = applyDeal(basePrice, activeDiscount);
          const lineTotal = roundMoney(unitPrice * item.quantity);

          sellerTotal = roundMoney(sellerTotal + lineTotal);
          lines.push({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice,
            subTotal: lineTotal,
          });
        }

        if (sellerTotal < cfg.minOrderAmountPerSeller) {
          throw ERR.BELOW_MINIMUM_ORDER({
            minimum: cfg.minOrderAmountPerSeller,
            current: sellerTotal,
          });
        }

        // Clamp platform fee to [minPlatformFee, maxPlatformFee]
        const rawFee = sellerTotal * (cfg.platformFeePercent / 100);
        const fee = roundMoney(
          Math.min(cfg.maxPlatformFee, Math.max(cfg.minPlatformFee, rawFee)),
        );

        const adv = roundMoney(
          Math.min(
            cfg.advanceCapAmount,
            Math.max(
              cfg.advanceMinAmount,
              sellerTotal * (cfg.advancePercent / 100),
            ),
          ),
        );

        grandTotal = roundMoney(grandTotal + sellerTotal);
        grandFee = roundMoney(grandFee + fee);
        totalAdvance = roundMoney(totalAdvance + adv);

        const window = windowMap.get(sellerItems[0].pickupWindowId)!;
        const pickupDeadline = istTimeToUTCDate(
          window.endTime,
          sellerItems[0].pickupDate,
        );

        subOrderData.push({
          sellerId,
          sellerTotal,
          fee,
          adv,
          remaining: roundMoney(sellerTotal - adv),
          pickupWindowId: sellerItems[0].pickupWindowId,
          pickupDate: sellerItems[0].pickupDate,
          pickupDeadline,
          lines,
        });
      }

      if (grandTotal <= 0 || totalAdvance <= 0) {
        logger.error(
          { grandTotal, totalAdvance },
          "Order totals are non-positive — data integrity issue",
        );
        throw ERR.INTERNAL_ERROR;
      }

      const order = await tx.order.create({
        data: {
          buyerId,
          cartSessionId,
          totalAmount: grandTotal,
          subTotal: grandTotal,
          platformFee: grandFee,
          advanceAmount: totalAdvance,
        },
      });

      const subOrders = [];
      for (const sd of subOrderData) {
        const shortId = generateShortId();
        const sub = await tx.subOrder.create({
          data: {
            orderId: order.id,
            shortId,
            sellerId: sd.sellerId,
            totalAmount: sd.sellerTotal,
            platformFee: sd.fee,
            advanceAmount: sd.adv,
            remainingAmount: sd.remaining,
            pickupWindowId: sd.pickupWindowId,
            pickupDate: sd.pickupDate,
            pickupDeadline: sd.pickupDeadline,
            orderItems: { create: sd.lines },
          },
          include: { orderItems: true },
        });

        await tx.orderStatusHistory.create({
          data: {
            subOrderId: sub.id,
            orderId: order.id,
            fromStatus: null,
            toStatus: "PENDING",
          },
        });
        subOrders.push(sub);
      }
      return { order, subOrders, totalAdvance };
    });

    // Invalidate product caches since available stock changed
    await Promise.all(
      uniqueProductIds.map((id) =>
        cacheInvalidate.product(id, productMap.get(id)?.sellerId ?? ""),
      ),
    );

    // Load-test mock bypass strictly disabled in production
    if (
      process.env.NODE_ENV !== "production" &&
      process.env.LOAD_TEST_MODE === "true"
    ) {
      return {
        order: result.order,
        subOrders: result.subOrders,
        totalAdvance: result.totalAdvance,
        razorpayOrderId: "mock_order",
      };
    }

    // 3. Create combined Razorpay advance order
    const rz = getRazorPay();
    let rzOrder;
    const rzStart = Date.now();

    try {
      rzOrder = await rz.orders.create({
        amount: Math.round(result.totalAdvance * 100),
        currency: "INR",
        receipt: result.order.id,
      });
      metrics.paymentDuration("create_order", Date.now() - rzStart);
    } catch (err) {
      metrics.paymentDuration("create_order", Date.now() - rzStart);
      metrics.paymentError("create_order", "razorpay_api");
      metrics.paymentEvent("create_order_failed");
      logger.error(
        { err, orderId: result.order.id },
        "Razorpay order creation failed — rolling back stock",
      );

      await prisma
        .$transaction([
          ...result.subOrders.flatMap((sub) =>
            (sub.orderItems ?? []).map((oi) =>
              prisma.product.update({
                where: { id: oi.productId },
                data: { available: { increment: oi.quantity } },
              }),
            ),
          ),
          ...result.subOrders.map((sub) =>
            prisma.subOrder.update({
              where: { id: sub.id },
              data: {
                status: "CANCELLED",
                cancelledAt: new Date(),
                cancellationReason: "Razorpay initialization failed",
              },
            }),
          ),
        ])
        .catch((rollbackErr) => {
          metrics.paymentError("rollback", "rollback_failed");
          metrics.dbError("transaction", "rollback_failed");
          logger.error(
            { rollbackErr, orderId: result.order.id },
            "Stock rollback also failed — manual intervention needed",
          );
        },
        );

      await Promise.all(
        uniqueProductIds.map((id) =>
          cacheInvalidate.product(id, productMap.get(id)?.sellerId ?? ""),
        ),
      );

      throw ERR.RAZORPAY_ERROR;
    }

    // Persist Razorpay advance order ID + Payment records atomically
    await prisma.$transaction([
      prisma.order.update({
        where: { id: result.order.id },
        data: { razorpayAdvanceId: rzOrder.id },
      }),
      ...result.subOrders.map((sub) =>
        prisma.subOrder.update({
          where: { id: sub.id },
          data: { razorpayAdvanceId: rzOrder.id },
        }),
      ),
      ...result.subOrders.map((sub) =>
        prisma.payment.create({
          data: {
            subOrderId: sub.id,
            type: "ADVANCE",
            status: "CREATED",
            amount: sub.advanceAmount,
            razorpayOrderId: rzOrder.id,
          },
        }),
      ),
    ]);

    metrics.orderEvent("created");
    return { ...result, razorpayOrderId: rzOrder.id };
  },

  /**
   * Cancels a PENDING or CONFIRMED SubOrder atomically.
   * - Restores reserved stock for all orderItems.
   * - Records a Refund row ONLY if the advance was actually paid (`status === "CONFIRMED"`
   *   with a PAID advance payment). Unpaid PENDING orders yield `refundAmount = 0`.
   * - Note: Razorpay's live `.refund()` API is intentionally not invoked because Kridha
   *   runs on a Razorpay developer test-mode account; refunds are tracked in the Refund ledger.
   */
  async cancel(subOrderId: string, userId: string, reason?: string) {
    const txResult = await prisma.$transaction(async (tx) => {
      const sub = await tx.subOrder.findUnique({
        where: { id: subOrderId },
        include: {
          order: { select: { buyerId: true } },
          orderItems: { select: { productId: true, quantity: true } },
          payments: {
            where: { type: "ADVANCE", status: "PAID" },
            select: { id: true, amount: true },
          },
        },
      });
      if (!sub) throw ERR.SUBORDER_NOT_FOUND;

      const isBuyer = sub.order.buyerId === userId;
      const isSeller = sub.sellerId === userId;
      if (!isBuyer && !isSeller) throw ERR.FORBIDDEN;

      if (!isCancellable(sub.status)) {
        throw ERR.INVALID_TRANSITION({
          currentStatus: sub.status,
          cancellableStatuses: ["PENDING", "CONFIRMED"],
        });
      }
      validateTransition(sub.status, "CANCELLED");

      // Conditional update prevents concurrent double-cancel / double-stock-restore
      const updated = await tx.subOrder.updateMany({
        where: { id: subOrderId, status: sub.status },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledBy: userId,
          cancellationReason: reason ?? null,
        },
      });
      if (updated.count === 0) {
        throw ERR.INVALID_TRANSITION({
          currentStatus: sub.status,
          cancellableStatuses: ["PENDING", "CONFIRMED"],
        });
      }

      // Restore reserved inventory
      for (const item of sub.orderItems) {
        await tx.product.update({
          where: { id: item.productId },
          data: { available: { increment: item.quantity } },
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          subOrderId,
          orderId: sub.orderId,
          fromStatus: sub.status,
          toStatus: "CANCELLED",
          changedById: userId,
          note: reason,
        },
      });

      if (isSeller) {
        const updatedSeller = await tx.sellerProfile.update({
          where: { userId },
          data: { reliabilityScore: { decrement: 15 } },
          select: { reliabilityScore: true },
        });
        if (updatedSeller.reliabilityScore < 0) {
          await tx.sellerProfile.update({
            where: { userId },
            data: { reliabilityScore: 0 },
          });
        }
      }

      // Only paid CONFIRMED orders are eligible for a refund ledger entry
      const advancePaid =
        sub.status === "CONFIRMED" && sub.payments.length > 0;
      const cancelledBy = isSeller ? "SELLER" : "BUYER";
      const refundAmount = advancePaid
        ? calcRefundAmount(sub.advanceAmount, sub.pickupDeadline, cancelledBy)
        : 0;

      if (refundAmount > 0) {
        // Ledger-recorded refund (test-mode developer account: no live Razorpay refund API call)
        await tx.refund.create({
          data: {
            subOrderId,
            amount: refundAmount,
            reason: `Cancellation by ${cancelledBy.toLowerCase()}`,
            status: "INITIATED",
          },
        });
      }

      return {
        refundAmount,
        refundStatus: refundAmount > 0 ? "INITIATED" : "NOT_APPLICABLE",
        sellerId: sub.sellerId,
        productIds: sub.orderItems.map((i) => i.productId),
      };
    });

    await Promise.all([
      ...txResult.productIds.map((pid) =>
        cacheInvalidate.product(pid, txResult.sellerId),
      ),
      notificationService
        .orderCancelled(subOrderId, userId, txResult.refundAmount)
        .catch((err) =>
          logger.warn({ err, subOrderId }, "cancel notification failed"),
        ),
    ]);

    metrics.orderEvent("cancelled");
    return {
      refundAmount: txResult.refundAmount,
      refundStatus: txResult.refundStatus,
    };
  },

  async createFromCart(buyerId: string, cartSessionId: string) {
    const cart = await prisma.cartSession.findFirst({
      where: {
        id: cartSessionId,
        userId: buyerId,
        expiresAt: { gt: new Date() },
      },
      include: {
        cartItems: { include: { product: { include: { priceTiers: true } } } },
      },
    });
    if (!cart || !cart.cartItems.length) throw ERR.CART_EMPTY;

    const items: CreateItem[] = cart.cartItems.map((ci) => ({
      productId: ci.productId,
      quantity: ci.quantity,
      pickupWindowId: ci.pickupWindowId,
      pickupDate: ci.pickupDate,
    }));
    const result = await orderService.create(buyerId, items, cartSessionId);

    await prisma.cartItem.deleteMany({ where: { cartSessionId: cart.id } });
    await cacheInvalidate.cart(buyerId);
    return result;
  },

  async getSubOrders(userId: string, q: GetOrdersInput) {
    return orderRepo.listSubOrders(userId, {
      status: q.status as OrderStatus,
      page: q.page ?? 1,
      limit: q.limit ?? 20,
      sortBy: (q.sortBy ?? "created_desc") as "created_asc" | "created_desc",
    });
  },
};
