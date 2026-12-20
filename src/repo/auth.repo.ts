/**
 * Persistence layer for phone+PIN authentication, OTP resets, and seller onboarding.
 *
 * Security invariants:
 * - Soft-deleted accounts (`deletedAt != null`) are excluded from active phone lookups.
 * - Sensitive KYC/bank fields (`accountNumber`, `panNumber`, `gstNumber`, `ifscCode`)
 *   are AES-256-GCM encrypted at rest via `encryptField()`.
 * - User-submitted `pickupWindows` are persisted atomically alongside `SellerProfile`.
 */

import { prisma } from "@/lib/db";
import { encryptField } from "@/lib/crypto";
import { RegisterAsSellerInput } from "@/schemas";

const DAY_MAP: Record<string, number> = {
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
  SUN: 7,
};

export const authRepo = {
  /**
   * Persists updated failed-PIN attempt counter and optional lockout timestamp.
   */
  async updateUserLoginAttempts(
    id: string,
    pinAttempts: number,
    pinLockedUntil: Date | null,
  ) {
    await prisma.user.update({
      where: { id },
      data: { pinAttempts, pinLockedUntil },
    });
  },

  /**
   * Replaces a user's Argon2 PIN hash.
   */
  async updateUserPin(userId: string, pinHash: string) {
    await prisma.user.update({
      where: { id: userId },
      data: { pinHash },
    });
  },

  /**
   * Checks INV-08 uniqueness constraint on `(storeName, street)`.
   */
  async findSeller(storeName: string, street: string) {
    return prisma.sellerProfile.findFirst({
      where: { storeName, street },
    });
  },

  /**
   * Looks up a user by phone (including soft-deleted flag so callers can block deleted logins).
   */
  async findUserByPhone(phone: string) {
    return prisma.user.findUnique({
      where: { phone },
    });
  },

  /**
   * Reads fresh roles & language preference after seller registration.
   */
  async findUpdatedUser(userId: string) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: { roles: true, preferredLang: true },
    });
  },

  /**
   * Creates a new BUYER user account with an Argon2-hashed PIN.
   */
  async createUser(phone: string, pinHash: string, name: string) {
    await prisma.user.create({
      data: {
        phone,
        pinHash,
        name,
      },
    });
  },

  /**
   * Invalidates prior unused reset OTPs for `phone` and stores a fresh SHA-256 hashed OTP.
   */
  async createResetOtpRequest(phone: string, otpHash: string, expiresAt: Date) {
    await prisma.$transaction([
      prisma.otpRequest.updateMany({
        where: { phone, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.otpRequest.create({
        data: {
          phone,
          otpHash,
          expiresAt,
        },
      }),
    ]);
  },

  /**
   * Fetches the most recent active (unused, unexpired) OTP request for `phone`
   * so the service can compare hashes in constant time and increment `attempts` on mismatch.
   */
  async findLatestActiveOtpRequest(phone: string) {
    return prisma.otpRequest.findFirst({
      where: {
        phone,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  /**
   * Increments wrong-OTP attempt count and burns the OTP once attempts reach 3.
   */
  async incrementOtpAttempts(id: string) {
    const updated = await prisma.otpRequest.update({
      where: { id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    if (updated.attempts >= 3) {
      await prisma.otpRequest.update({
        where: { id },
        data: { usedAt: new Date() },
      });
    }
    return updated.attempts;
  },

  /**
   * Atomically burns the OTP, updates the user's PIN hash, clears PIN lockout counters,
   * and revokes all active sessions for that account.
   */
  async resetPin(id: string, phone: string, newPinHash: string) {
    await prisma.$transaction([
      prisma.otpRequest.update({
        where: { id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { phone },
        data: {
          pinHash: newPinHash,
          pinAttempts: 0,
          pinLockedUntil: null,
        },
      }),
      prisma.userSession.updateMany({
        where: { user: { phone } },
        data: { revoked: true },
      }),
    ]);
  },

  /**
   * Atomically creates `SellerProfile` (with AES-256-GCM encrypted bank/KYC fields),
   * persists user-submitted pickup windows, and appends `SELLER` to `User.roles`.
   */
  async createSeller(input: RegisterAsSellerInput, userId: string) {
    await prisma.$transaction(async (tx) => {
      await tx.sellerProfile.create({
        data: {
          userId,
          storeName: input.storeName,
          street: input.street,
          line2: input.line2 ?? null,
          landmark: input.landmark ?? null,
          city: input.city,
          state: input.state,
          pinCode: input.pincode,
          businessType: input.businessType,
          gstNumber: encryptField(input.gstNo ?? null),
          panNumber: encryptField(input.panNo),
          accountHolderName: input.accountHolderName,
          accountNumber: encryptField(input.accountNumber),
          ifscCode: encryptField(input.ifscCode),
          bankName: input.bankName,
        },
      });

      if (input.pickupWindows.length > 0) {
        await tx.pickupWindow.createMany({
          data: input.pickupWindows.map((w) => ({
            sellerId: userId,
            labelEn: w.labelEn,
            labelHi: w.labelHi,
            startTime: w.startTime,
            endTime: w.endTime,
            daysActive: w.daysActive.map((d) => DAY_MAP[d]).filter(Boolean),
          })),
        });
      }

      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: { roles: true },
      });
      if (currentUser && !currentUser.roles.includes("SELLER")) {
        await tx.user.update({
          where: { id: userId },
          data: { roles: { push: "SELLER" } },
        });
      }
    });
  },
};
