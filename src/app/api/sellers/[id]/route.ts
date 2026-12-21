/**
 * GET /api/sellers/[id]
 * Public storefront endpoint returning safe, non-sensitive supplier metadata,
 * active IST pickup windows, active products with tiers/deals, and recent buyer reviews.
 *
 * Security invariant:
 * - Never selects or exposes bank details, PAN, GST, or phone numbers.
 * - Only returns stores with `profileStatus === "VERIFIED"` and non-deleted owner accounts.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleError } from "@/lib/handleError";
import { ERR } from "@/lib/errors";
import { applyDeal, calcUnitPrice } from "@/lib/pricing";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const now = new Date();

    const seller = await prisma.sellerProfile.findFirst({
      where: {
        userId: id,
        profileStatus: "VERIFIED",
        user: { deletedAt: null },
      },
      select: {
        userId: true,
        storeName: true,
        street: true,
        landmark: true,
        city: true,
        state: true,
        businessType: true,
        storeImages: true,
        sellerRating: true,
        sellerRatingCount: true,
        reliabilityScore: true,
        createdAt: true,
        user: {
          select: { name: true, profileImageUrl: true },
        },
      },
    });

    if (!seller) {
      throw ERR.SELLER_NOT_FOUND;
    }

    const [pickupWindows, rawProducts, rawReviews] = await Promise.all([
      prisma.pickupWindow.findMany({
        where: { sellerId: id, deletedAt: null },
        select: {
          id: true,
          labelEn: true,
          labelHi: true,
          startTime: true,
          endTime: true,
          daysActive: true,
        },
        orderBy: { startTime: "asc" },
      }),
      prisma.product.findMany({
        where: { sellerId: id, productStatus: "ACTIVE", deletedAt: null },
        include: {
          priceTiers: true,
          deals: {
            where: { status: "ACTIVE", expiresAt: { gt: now } },
            take: 1,
          },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.review.findMany({
        where: { sellerId: id },
        include: {
          user: { select: { name: true } },
          product: { select: { nameEn: true, nameHi: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    const products = rawProducts.map((p) => {
      const deal = p.deals[0] ?? null;
      const basePrice = p.priceTiers.length
        ? calcUnitPrice(p.minOrderQuantity, p.priceTiers)
        : 0;
      const minPrice = applyDeal(basePrice, deal?.discountPercent ?? null);

      return {
        id: p.id,
        nameEn: p.nameEn,
        nameHi: p.nameHi,
        description: p.description,
        category: p.category,
        isBranded: p.isBranded,
        unit: p.unit,
        unitIncrement: p.unitIncrement,
        minOrderQuantity: p.minOrderQuantity,
        available: p.available,
        imageUrls: p.imageUrls,
        blurHash: p.blurHash,
        city: p.city,
        distance_km: 0,
        min_price: minPrice,
        dealDiscountPercent: deal?.discountPercent ?? null,
        dealExpiresAt: deal?.expiresAt?.toISOString() ?? null,
        priceTiers: p.priceTiers.map((t) => ({
          id: t.id,
          productId: t.productId,
          minQty: t.minQty,
          maxQty: t.maxQty,
          pricePerUnit: t.pricePerUnit,
        })),
        seller: {
          id: seller.userId,
          storeName: seller.storeName,
          reliabilityScore: seller.reliabilityScore,
          sellerRating: seller.sellerRating,
        },
      };
    });

    const reviews = rawReviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
      buyerName: r.user?.name ?? "Verified Buyer",
      product: r.product,
    }));

    return NextResponse.json({
      success: true,
      data: {
        seller: {
          id: seller.userId,
          storeName: seller.storeName,
          ownerName: seller.user.name,
          street: seller.street,
          landmark: seller.landmark,
          city: seller.city,
          state: seller.state,
          businessType: seller.businessType,
          storeImages: seller.storeImages,
          sellerRating: seller.sellerRating,
          sellerRatingCount: seller.sellerRatingCount,
          reliabilityScore: seller.reliabilityScore,
          memberSince: seller.createdAt,
        },
        pickupWindows,
        products,
        reviews,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
