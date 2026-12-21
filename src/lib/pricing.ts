/**
 * Pure pricing, deal-discount, and advance-calculation helpers shared by
 * server services and client breakdown components.
 */

import { PriceTier } from "@/types/dashboard";
import { AppError } from "./errors";
import { calcRefundAmount as calcRefundAmountFromDate } from "./refund";

/** Rounds an INR amount to 2 decimal places (paise precision). */
export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/**
 * Selects the applicable unit price for `quantity` from a product's price tiers.
 * Tiers are sorted ascending by `minQty`; the highest tier with `minQty <= quantity` wins.
 */
export function calcUnitPrice(quantity: number, tiers: PriceTier[]): number {
  if (!tiers.length) {
    throw new AppError("PRICE_TIER_NOT_FOUND", "No Price Tier Found", 404);
  }

  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  let price = sorted[0].pricePerUnit;

  for (const tier of sorted) {
    if (quantity >= tier.minQty) {
      price = tier.pricePerUnit;
    }
  }

  return price;
}

/**
 * Applies an active percentage deal discount to a base price, rounded to 2 decimal places.
 */
export function applyDeal(
  basePrice: number,
  discountPercent: number | null,
): number {
  if (!discountPercent || discountPercent <= 0) return basePrice;
  const clamped = Math.min(100, discountPercent);
  return roundMoney(basePrice * (1 - clamped / 100));
}

/**
 * Default client-side advance preview: MIN(₹500, MAX(₹100, 5% of total)).
 * Authoritative server calculation reads `PlatformConfig`.
 */
export function calcAdvance(orderTotal: number): number {
  return Math.min(500, Math.max(100, Math.round(orderTotal * 0.05)));
}

/**
 * Default client-side platform fee preview matching `PlatformConfig`:
 * 2.0% of seller order subtotal, clamped to [₹10, ₹500] per seller.
 * Authoritative server calculation in `orderService.create` reads `PlatformConfig`.
 */
export function calcPlatformFee(sellerTotal: number): number {
  if (sellerTotal <= 0) return 0;
  return roundMoney(Math.min(500, Math.max(10, sellerTotal * 0.02)));
}

/**
 * Delegates to the canonical refund tier calculator in `src/lib/refund.ts`
 * so frontend previews and backend cancellation ledgers never drift.
 */
export function calcRefundAmount(
  advance: number,
  pickupDeadline: string | Date,
  cancelledBy: "BUYER" | "SELLER",
): number {
  const deadline =
    pickupDeadline instanceof Date ? pickupDeadline : new Date(pickupDeadline);
  return calcRefundAmountFromDate(advance, deadline, cancelledBy);
}
