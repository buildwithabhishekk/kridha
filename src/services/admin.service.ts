/**
 * Business logic for platform admin operations.
 *
 * Security invariants:
 * - Constant-time login verification uses a valid cost-12 bcrypt dummy hash (`$2b$12$...`)
 *   so missing admin emails cannot be distinguished by response timing.
 * - Unmasked bank account / PAN details are returned ONLY to `SUPER_ADMIN`; `REVIEWER`
 *   admins receive masked values (`****1234`).
 * - `bankVerified` is set to `true` ONLY on `verifySeller`, `false` on `rejectSeller`,
 *   and left unchanged on `suspendSeller`.
 */

import { AdminRole, KycStatus, SellerStatus } from "@prisma/client";
import { adminRepo } from "@/repo/admin.repo";
import { hashAdminPassword, verifyAdminPassword } from "@/lib/adminPassword";
import { signAdminToken } from "@/lib/adminJwt";
import { ERR } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  decryptField,
  maskAccountNumber,
  maskPanNumber,
} from "@/lib/crypto";
import type {
  AdminLoginInput,
  AdminCreateInput,
  AdminVerifySellerInput,
} from "@/schemas/admin.schemas";

// Valid cost-12 bcrypt hash (60 chars) so `bcrypt.compare` always performs full work on missing email.
const BCRYPT_DUMMY_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu6S3sL9F/9k7V5uK8M3rT2wX4yZ1aB2C";

export const adminService = {
  /**
   * Authenticates an admin by email + password and signs a 2-hour `kridha_admin` JWT.
   */
  async login(input: AdminLoginInput, ip: string) {
    const email = input.email.toLowerCase().trim();
    const admin = await adminRepo.findByEmail(email);

    const hash = admin?.passwordHash ?? BCRYPT_DUMMY_HASH;
    const valid = await verifyAdminPassword(input.password, hash);

    if (!admin || !valid) {
      logger.warn(
        { email, ip, action: "admin.login.fail" },
        "Admin login failed",
      );
      throw ERR.ADMIN_INVALID_CREDENTIALS;
    }

    await adminRepo.updateLastLogin(admin.id);
    const token = signAdminToken(admin.id, admin.role);

    logger.info(
      { adminId: admin.id, ip, action: "admin.login.success" },
      "Admin logged in",
    );
    return {
      token,
      admin: { id: admin.id, name: admin.name, role: admin.role },
    };
  },

  /**
   * Returns current authenticated admin metadata for the admin panel navbar & role gating.
   */
  async getMe(adminId: string) {
    const admin = await adminRepo.findById(adminId);
    if (!admin) throw ERR.UNAUTHENTICATED;
    return { id: admin.id, name: admin.name, role: admin.role };
  },

  async listSellers(status?: string, page?: number) {
    const s = status as SellerStatus | undefined;
    return adminRepo.listSellers(s, page);
  },

  /**
   * Returns full seller detail for admin review.
   * Decrypts AES-256-GCM bank/KYC columns; reveals raw account/PAN ONLY to `SUPER_ADMIN`.
   */
  async getSellerDetail(userId: string, viewerRole: AdminRole) {
    const seller = await adminRepo.getSellerDetail(userId);
    if (!seller) throw ERR.SELLER_NOT_FOUND;

    const isSuperAdmin = viewerRole === AdminRole.SUPER_ADMIN;
    return {
      ...seller,
      accountNumber: isSuperAdmin
        ? decryptField(seller.accountNumber)
        : maskAccountNumber(seller.accountNumber),
      panNumber: isSuperAdmin
        ? decryptField(seller.panNumber)
        : maskPanNumber(seller.panNumber),
      gstNumber: decryptField(seller.gstNumber),
      ifscCode: decryptField(seller.ifscCode),
    };
  },

  async verifySeller(
    adminId: string,
    userId: string,
    input: AdminVerifySellerInput,
  ) {
    const seller = await adminRepo.getSellerDetail(userId);
    if (!seller) throw ERR.SELLER_NOT_FOUND;
    if (seller.profileStatus === SellerStatus.VERIFIED) {
      throw ERR.SELLER_ALREADY_VERIFIED;
    }

    const prev = {
      profileStatus: seller.profileStatus,
      kycStatus: seller.kycStatus,
      bankVerified: seller.bankVerified,
    };

    const updated = await adminRepo.updateSellerStatus(
      userId,
      SellerStatus.VERIFIED,
      KycStatus.VERIFIED,
      true,
    );

    await adminRepo.logAction(
      adminId,
      "VERIFY_SELLER",
      "SellerProfile",
      userId,
      input.note,
      { previous: prev },
    );

    logger.info(
      { adminId, sellerId: userId, action: "admin.verify_seller" },
      "Seller verified",
    );
    return updated;
  },

  async rejectSeller(
    adminId: string,
    userId: string,
    input: AdminVerifySellerInput,
  ) {
    const seller = await adminRepo.getSellerDetail(userId);
    if (!seller) throw ERR.SELLER_NOT_FOUND;

    const prev = {
      profileStatus: seller.profileStatus,
      kycStatus: seller.kycStatus,
      bankVerified: seller.bankVerified,
    };

    const updated = await adminRepo.updateSellerStatus(
      userId,
      SellerStatus.DEACTIVATED,
      KycStatus.REJECTED,
      false,
    );

    await adminRepo.logAction(
      adminId,
      "REJECT_SELLER",
      "SellerProfile",
      userId,
      input.note,
      { previous: prev },
    );

    logger.warn(
      { adminId, sellerId: userId, reason: input.note },
      "Seller rejected",
    );
    return updated;
  },

  async suspendSeller(adminId: string, userId: string, note?: string) {
    const seller = await adminRepo.getSellerDetail(userId);
    if (!seller) throw ERR.SELLER_NOT_FOUND;

    const updated = await adminRepo.updateSellerStatus(
      userId,
      SellerStatus.DEACTIVATED,
      seller.kycStatus,
      undefined,
    );

    await adminRepo.logAction(
      adminId,
      "SUSPEND_SELLER",
      "SellerProfile",
      userId,
      note,
      { previous: { profileStatus: seller.profileStatus } },
    );

    logger.warn({ adminId, sellerId: userId }, "Seller suspended");
    return updated;
  },

  async createAdmin(creatorId: string, input: AdminCreateInput) {
    const passwordHash = await hashAdminPassword(input.password);
    const admin = await adminRepo.create(
      input.email.toLowerCase().trim(),
      passwordHash,
      input.name,
      input.role as AdminRole,
    );

    await adminRepo.logAction(
      creatorId,
      "CREATE_ADMIN",
      "AdminUser",
      admin.id,
      `Created ${admin.role} account for ${admin.email}`,
    );

    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    };
  },

  async listAdmins() {
    return adminRepo.listAdmins();
  },

  async getAuditLog(targetId?: string, adminId?: string) {
    return adminRepo.getAuditLog(targetId, adminId);
  },
};
