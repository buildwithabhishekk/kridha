/**
 * Persistence layer for platform administrator authentication, seller KYC review,
 * and immutable `AdminAuditLog` writes.
 */

import { prisma } from "@/lib/db";
import { AdminRole, SellerStatus, KycStatus, Prisma } from "@prisma/client";

export const adminRepo = {
  async findByEmail(email: string) {
    return prisma.adminUser.findUnique({ where: { email } });
  },

  async findById(id: string) {
    return prisma.adminUser.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, role: true },
    });
  },

  async create(
    email: string,
    passwordHash: string,
    name: string,
    role: AdminRole,
  ) {
    return prisma.adminUser.create({
      data: { email, passwordHash, name, role },
    });
  },

  async updateLastLogin(id: string) {
    await prisma.adminUser.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  },

  async listAdmins() {
    return prisma.adminUser.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        lastLoginAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    });
  },

  async listSellers(status?: SellerStatus, page = 1, limit = 20) {
    const safePage = Math.max(1, Number.isFinite(page) ? page : 1);
    const where = status ? { profileStatus: status } : {};
    const [sellers, total] = await Promise.all([
      prisma.sellerProfile.findMany({
        where,
        skip: (safePage - 1) * limit,
        take: limit,
        select: {
          userId: true,
          storeName: true,
          city: true,
          state: true,
          profileStatus: true,
          kycStatus: true,
          sellerRating: true,
          reliabilityScore: true,
          createdAt: true,
          user: { select: { name: true, phone: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.sellerProfile.count({ where }),
    ]);
    return {
      sellers,
      total,
      page: safePage,
      limit,
      hasMore: safePage * limit < total,
    };
  },

  async getSellerDetail(userId: string) {
    return prisma.sellerProfile.findUnique({
      where: { userId },
      include: {
        user: { select: { name: true, phone: true, createdAt: true } },
      },
    });
  },

  /**
   * Updates seller KYC/profile status and explicitly sets `bankVerified` only when supplied
   * so REJECT (`false`) and SUSPEND (`undefined`) never falsely mark a bank account verified.
   */
  async updateSellerStatus(
    userId: string,
    profileStatus: SellerStatus,
    kycStatus: KycStatus,
    bankVerified?: boolean,
  ) {
    return prisma.sellerProfile.update({
      where: { userId },
      data: {
        profileStatus,
        kycStatus,
        ...(bankVerified !== undefined ? { bankVerified } : {}),
      },
      select: {
        userId: true,
        profileStatus: true,
        kycStatus: true,
        bankVerified: true,
      },
    });
  },

  async logAction(
    adminId: string,
    action: string,
    targetType: string,
    targetId: string,
    note?: string,
    metadata?: Prisma.InputJsonValue,
  ) {
    await prisma.adminAuditLog.create({
      data: { adminId, action, targetType, targetId, note, metadata },
    });
  },

  async getAuditLog(targetId?: string, adminId?: string, limit = 50) {
    return prisma.adminAuditLog.findMany({
      where: {
        ...(targetId ? { targetId } : {}),
        ...(adminId ? { adminId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        admin: { select: { name: true, email: true } },
      },
    });
  },
};
