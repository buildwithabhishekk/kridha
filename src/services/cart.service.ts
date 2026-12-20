/**
 * Cart management service.
 *
 * Invariants enforced:
 * - One active CartSession per user (30-min sliding TTL).
 * - Sellers cannot add their own products to cart.
 * - Quantities are checked against `minOrderQuantity`, `maxOrderQuantity`, and `unitIncrement`.
 * - Active deals are applied to tier pricing both on add and on quantity updates/increments.
 */

import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import { applyDeal, calcUnitPrice, roundMoney } from "@/lib/pricing";
import type { AddItemToCartInput, UpdateCartItemInput } from "@/schemas";
import {
  istTimeToUTCDate,
  todayMidnightIST,
  isTodayInIST,
  istDayOfWeek,
} from "@/lib/time";
import { cacheInvalidate } from "@/lib/redis";

const CART_INCLUDE = {
  cartItems: {
    include: {
      product: {
        include: {
          priceTiers: true,
          deals: {
            where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
            take: 1,
          },
          seller: { select: { storeName: true, city: true } },
        },
      },
      pickupWindow: true,
    },
  },
} as const;

function validateQuantityBounds(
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

export const cartService = {
  async getOrCreate(userId: string) {
    let cart = await prisma.cartSession.findFirst({
      where: { userId, expiresAt: { gt: new Date() } },
      include: CART_INCLUDE,
    });
    if (!cart) {
      cart = await prisma.cartSession.create({
        data: { userId, expiresAt: new Date(Date.now() + 30 * 60_000) },
        include: CART_INCLUDE,
      });
    }
    return cart;
  },

  async addItem(userId: string, input: AddItemToCartInput) {
    const now = new Date();
    const product = await prisma.product.findFirst({
      where: {
        id: input.productId,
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
    if (!product) throw ERR.PRODUCT_NOT_FOUND;

    // Prevent sellers from ordering their own inventory
    if (product.sellerId === userId) throw ERR.FORBIDDEN;

    // Validate pickup window belongs to this product's seller
    const window = await prisma.pickupWindow.findFirst({
      where: {
        id: input.pickupWindowId,
        sellerId: product.sellerId,
        deletedAt: null,
      },
    });
    if (!window) throw ERR.WINDOW_UNAVAILABLE;

    const pickupDate = new Date(input.pickupDate);
    if (pickupDate < todayMidnightIST()) throw ERR.INVALID_PICKUP_DATE;

    if (!window.daysActive.includes(istDayOfWeek(pickupDate))) {
      throw ERR.INVALID_PICKUP_DATE;
    }

    // Same-day bookings are allowed for any window that has not closed yet
    if (isTodayInIST(pickupDate)) {
      const windowEnd = istTimeToUTCDate(window.endTime, pickupDate);
      if (now > windowEnd) {
        throw ERR.WINDOW_UNAVAILABLE;
      }
    }

    validateQuantityBounds(input.quantity, product);

    if (product.available < input.quantity) {
      throw ERR.INSUFFICIENT_STOCK({
        productId: product.id,
        productName: product.nameEn,
        requested: input.quantity,
        available: product.available,
      });
    }

    const activeDiscount = product.deals[0]?.discountPercent ?? null;

    const cartItem = await prisma.$transaction(async (tx) => {
      let cart = await tx.cartSession.findFirst({
        where: { userId, expiresAt: { gt: now } },
        select: { id: true },
      });

      const nextExpiry = new Date(Date.now() + 30 * 60_000);
      if (!cart) {
        cart = await tx.cartSession.create({
          data: { userId, expiresAt: nextExpiry },
          select: { id: true },
        });
      } else {
        await tx.cartSession.update({
          where: { id: cart.id },
          data: { expiresAt: nextExpiry },
        });
      }

      const existingItem = await tx.cartItem.findUnique({
        where: {
          cartSessionId_productId_pickupWindowId_pickupDate: {
            cartSessionId: cart.id,
            productId: input.productId,
            pickupWindowId: input.pickupWindowId,
            pickupDate,
          },
        },
      });

      const totalQty = (existingItem?.quantity ?? 0) + input.quantity;
      validateQuantityBounds(totalQty, product);
      if (product.available < totalQty) {
        throw ERR.INSUFFICIENT_STOCK({
          productId: product.id,
          productName: product.nameEn,
          requested: totalQty,
          available: product.available,
        });
      }

      const baseUnitPrice = calcUnitPrice(totalQty, product.priceTiers);
      const effectiveUnitPrice = applyDeal(baseUnitPrice, activeDiscount);
      const subTotal = roundMoney(effectiveUnitPrice * totalQty);

      if (existingItem) {
        return tx.cartItem.update({
          where: { id: existingItem.id },
          data: {
            quantity: totalQty,
            unitPrice: effectiveUnitPrice,
            subTotal,
          },
        });
      }

      return tx.cartItem.create({
        data: {
          cartSessionId: cart.id,
          productId: input.productId,
          quantity: totalQty,
          unitPrice: effectiveUnitPrice,
          subTotal,
          pickupWindowId: input.pickupWindowId,
          pickupDate,
        },
      });
    });

    await cacheInvalidate.cart(userId);
    return cartItem;
  },

  async updateItem(userId: string, itemId: string, input: UpdateCartItemInput) {
    const now = new Date();
    const item = await prisma.cartItem.findFirst({
      where: { id: itemId, cartSession: { userId } },
      include: {
        product: {
          include: {
            priceTiers: true,
            deals: {
              where: { status: "ACTIVE", expiresAt: { gt: now } },
              take: 1,
            },
          },
        },
        cartSession: true,
      },
    });
    if (!item) throw ERR.CART_ITEM_NOT_FOUND;

    validateQuantityBounds(input.quantity, item.product);

    if (item.product.available < input.quantity) {
      throw ERR.INSUFFICIENT_STOCK({
        productId: item.productId,
        productName: item.product.nameEn,
        requested: input.quantity,
        available: item.product.available,
      });
    }

    const baseUnitPrice = calcUnitPrice(input.quantity, item.product.priceTiers);
    const activeDiscount = item.product.deals[0]?.discountPercent ?? null;
    const unitPrice = applyDeal(baseUnitPrice, activeDiscount);

    const updated = await prisma.cartItem.update({
      where: { id: itemId },
      data: {
        quantity: input.quantity,
        unitPrice,
        subTotal: roundMoney(unitPrice * input.quantity),
      },
    });

    await cacheInvalidate.cart(userId);
    return updated;
  },

  async removeItem(userId: string, itemId: string) {
    const res = await prisma.$transaction(async (tx) => {
      const item = await tx.cartItem.findFirst({
        where: { id: itemId, cartSession: { userId } },
        select: { id: true },
      });

      if (!item) throw ERR.CART_ITEM_NOT_FOUND;

      await tx.cartItem.delete({ where: { id: item.id } });
      return { removed: 1 };
    });

    await cacheInvalidate.cart(userId);
    return res;
  },

  async clearCart(userId: string) {
    const cart = await prisma.cartSession.findFirst({
      where: { userId, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!cart) return { removed: 0 };
    const { count } = await prisma.cartItem.deleteMany({
      where: { cartSessionId: cart.id },
    });
    await cacheInvalidate.cart(userId);
    return { removed: count };
  },

  summarize(
    items: Array<{
      quantity: number;
      unitPrice: number;
      subTotal: number;
      product: { sellerId: string };
    }>,
  ) {
    const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmount = items.reduce((sum, item) => sum + item.subTotal, 0);
    const sellerIds = new Set(items.map((item) => item.product.sellerId));

    return {
      totalItems: items.length,
      totalQuantity: totalQty,
      totalAmount: roundMoney(totalAmount),
      sellerCount: sellerIds.size,
    };
  },
};
