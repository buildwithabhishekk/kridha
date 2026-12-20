/**
 * User profile and account-lifecycle persistence layer.
 *
 * Security invariants:
 * - Active order checks inspect BOTH buyer orders and seller sub-orders so a seller
 *   cannot delete an account with open customer commitments.
 * - Soft-deleting a user atomically revokes every `userSession` row for that account.
 */

import { prisma } from "@/lib/db";
import { EditUserAvatarInput, EditUserProfileInput } from "@/schemas";

export const userRepo = {
  async findUser(id: string) {
    return prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        phone: true,
        name: true,
        street: true,
        line2: true,
        landmark: true,
        city: true,
        state: true,
        profileImageUrl: true,
        preferredLang: true,
        roles: true,
        reliabilityScore: true,
        noShowCount: true,
        creditBalance: true,
        isFlagged: true,
        createdAt: true,
      },
    });
  },

  async updateUserProfile(id: string, body: EditUserProfileInput) {
    return prisma.user.update({
      where: { id },
      data: body,
      select: {
        id: true,
        name: true,
        street: true,
        line2: true,
        landmark: true,
        city: true,
        state: true,
        preferredLang: true,
        updatedAt: true,
      },
    });
  },

  /**
   * Returns any non-terminal SubOrder where `userId` is EITHER the buyer OR the seller.
   */
  async findActiveOrder(userId: string) {
    return prisma.subOrder.findFirst({
      where: {
        OR: [{ order: { buyerId: userId } }, { sellerId: userId }],
        status: { notIn: ["COMPLETED", "CANCELLED", "DISPUTED"] },
      },
      select: { id: true, status: true },
    });
  },

  /**
   * Soft-deletes the user and immediately revokes all active refresh sessions in one transaction.
   */
  async softDeleteUser(id: string) {
    await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: { deletedAt: new Date() },
      }),
      prisma.userSession.updateMany({
        where: { userId: id },
        data: { revoked: true },
      }),
    ]);
  },

  async findUserAvatar(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: { profileImagePublicId: true },
    });
  },

  async updateUserAvatar(id: string, avatar: EditUserAvatarInput) {
    return prisma.user.update({
      where: { id },
      data: {
        profileImageUrl: avatar.profileImageUrl,
        profileImagePublicId: avatar.profileImagePublicId,
      },
      select: { id: true, profileImageUrl: true },
    });
  },

  async deleteAvatar(id: string) {
    await prisma.user.update({
      where: { id },
      data: { profileImageUrl: null, profileImagePublicId: null },
    });
  },
};
