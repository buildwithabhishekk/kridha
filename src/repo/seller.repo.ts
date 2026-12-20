/**
 * Persistence layer for SellerProfile queries and updates.
 *
 * Security & schema invariants:
 * - `SubOrder.sellerId` and `Payout.sellerId` reference `SellerProfile.userId` (NOT `SellerProfile.id`).
 * - Sensitive KYC/bank fields (`accountNumber`, `panNumber`, `gstNumber`, `ifscCode`) are
 *   encrypted via AES-256-GCM before persisting to Supabase.
 */

import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import { encryptField } from "@/lib/crypto";
import { EditSellerProfileInput } from "@/schemas";

/**
 * Encrypts sensitive KYC and bank fields present in an update payload before DB write.
 */
function encryptSensitiveSellerFields(body: EditSellerProfileInput) {
  return {
    ...body,
    ...(body.accountNumber !== undefined
      ? { accountNumber: encryptField(body.accountNumber) }
      : {}),
    ...(body.panNumber !== undefined
      ? { panNumber: encryptField(body.panNumber) }
      : {}),
    ...(body.gstNumber !== undefined
      ? { gstNumber: encryptField(body.gstNumber) }
      : {}),
    ...(body.ifscCode !== undefined
      ? { ifscCode: encryptField(body.ifscCode) }
      : {}),
  };
}

export const sellerRepo = {
  async getSellerProfile(userId: string) {
    return prisma.sellerProfile.findUnique({
      where: { userId },
      include: {
        pickupWindows: {
          where: { deletedAt: null },
          orderBy: { createdAt: "asc" },
        },
      },
    });
  },

  async findSellerProfile(userId: string) {
    return prisma.sellerProfile.findUnique({
      where: { userId },
    });
  },

  async checkConflict(userId: string, newStoreName: string, newStreet: string) {
    return prisma.sellerProfile.findFirst({
      where: {
        storeName: newStoreName,
        street: newStreet,
        NOT: { userId },
      },
    });
  },

  async updateSeller(userId: string, body: EditSellerProfileInput) {
    return prisma.sellerProfile.update({
      where: { userId },
      data: encryptSensitiveSellerFields(body),
    });
  },

  async findSellerStoreImages(userId: string) {
    return prisma.sellerProfile.findUnique({
      where: { userId },
      select: { storeImages: true },
    });
  },

  /**
   * Updates sensitive KYC/bank fields (encrypted at rest) and forces admin re-verification.
   */
  async updateKycOrBank(userId: string, body: EditSellerProfileInput) {
    return prisma.sellerProfile.update({
      where: { userId },
      data: {
        ...encryptSensitiveSellerFields(body),
        kycStatus: "PENDING",
        profileStatus: "PENDING",
        bankVerified: false,
      },
    });
  },

  /**
   * Returns true only if the seller has zero active SubOrders and zero pending/processing Payouts.
   */
  async checkValidEdit(userId: string): Promise<boolean> {
    const seller = await prisma.sellerProfile.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!seller) throw ERR.FORBIDDEN;

    const [activeOrder, pendingPayout] = await Promise.all([
      prisma.subOrder.findFirst({
        where: {
          sellerId: seller.userId,
          status: {
            notIn: ["CANCELLED", "COMPLETED", "DISPUTED"],
          },
        },
        select: { id: true },
      }),
      prisma.payout.findFirst({
        where: {
          sellerId: seller.userId,
          status: {
            in: ["PENDING", "PROCESSING"],
          },
        },
        select: { id: true },
      }),
    ]);

    return !activeOrder && !pendingPayout;
  },
};
