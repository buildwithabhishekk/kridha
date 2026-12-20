/**
 * GET / PATCH /api/sellers/profile
 *
 * Security invariants:
 * - Decrypts AES-256-GCM bank/KYC columns for the owning seller and masks `accountNumber`
 *   to the last 4 digits in all seller responses (INV-17).
 * - Modifying KYC or bank fields is blocked (409) while active orders or payouts exist,
 *   and always resets `kycStatus`, `profileStatus`, and `bankVerified` for admin re-review.
 */

import { NextRequest, NextResponse } from "next/server";
import { handleError } from "@/lib/handleError";
import { requireRole } from "@/lib/get-user";
import { EditSellerProfileSchema } from "@/schemas";
import { ERR } from "@/lib/errors";
import { Role } from "@prisma/client";
import { sellerService } from "@/services/seller.service";
import { cacheInvalidate } from "@/lib/redis";
import { decryptField, maskAccountNumber } from "@/lib/crypto";

/**
 * Formats a persisted SellerProfile row for seller-facing API responses,
 * decrypting allowed fields and masking the bank account number.
 */
function formatSellerForOwner<
  T extends {
    accountNumber: string | null;
    panNumber: string | null;
    gstNumber: string | null;
    ifscCode: string | null;
  },
>(profile: T): T {
  return {
    ...profile,
    accountNumber: maskAccountNumber(profile.accountNumber),
    panNumber: decryptField(profile.panNumber),
    gstNumber: decryptField(profile.gstNumber),
    ifscCode: decryptField(profile.ifscCode),
  };
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole(req, Role.SELLER);
    const profile = await sellerService.getSellerProfile(user.userId);
    if (!profile) throw ERR.NOT_FOUND("SellerProfile");

    return NextResponse.json({
      success: true,
      data: formatSellerForOwner(profile),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(req, Role.SELLER);
    const body = EditSellerProfileSchema.parse(await req.json());
    const profile = await sellerService.findSeller(user.userId);
    if (!profile) throw ERR.NOT_FOUND("SellerProfile");

    if (body.storeName || body.street) {
      const newName = body.storeName ?? profile.storeName;
      const newStreet = body.street ?? profile.street;
      const conflict = await sellerService.checkConflict(
        user.userId,
        newName,
        newStreet,
      );
      if (conflict) throw ERR.STORE_EXISTS;
    }

    const isCriticalChange = Boolean(
      body.businessType ||
        body.gstNumber ||
        body.panNumber ||
        body.accountHolderName ||
        body.accountNumber ||
        body.bankName ||
        body.ifscCode,
    );

    let updated;
    if (isCriticalChange) {
      const valid = await sellerService.checkValidChange(user.userId);
      if (!valid) {
        throw ERR.ACCOUNT_HAS_ACTIVE_ORDERS;
      }
      updated = await sellerService.updateSellerCriticalDetails(
        user.userId,
        body,
      );
    } else {
      updated = await sellerService.updateSellerProfile(user.userId, body);
    }

    await cacheInvalidate.seller(user.userId);

    return NextResponse.json({
      success: true,
      data: formatSellerForOwner(updated),
    });
  } catch (err) {
    return handleError(err);
  }
}
