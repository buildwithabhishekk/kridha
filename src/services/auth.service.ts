/**
 * Buyer/seller authentication service (Phone + 4-digit Argon2id PIN).
 *
 * Security invariants:
 * - Zero top-level `await` Argon2 hashing on cold start (uses a precomputed valid Argon2id dummy hash).
 * - Constant-time verification on missing accounts prevents timing-based phone enumeration.
 * - Soft-deleted accounts (`deletedAt !== null`) are rejected identically to wrong credentials.
 * - Reset-PIN OTPs use CSPRNG (`crypto.randomInt`), constant-time SHA-256 comparison,
 *   silent 200 on unknown phone (no enumeration), and strict 3-attempt lockout.
 */

import argon2 from "argon2";
import crypto from "crypto";
import { ERR } from "@/lib/errors";
import { tokenService } from "./token.service";
import { pickupWindowService } from "./pickup-window.service";
import type {
  SignupInput,
  LoginInput,
  ResetPinRequestInput,
  ResetPinInput,
  RegisterAsSellerInput,
} from "@/schemas";
import { authRepo } from "@/repo/auth.repo";
import { logger } from "@/lib/logger";
import { metrics } from "@/lib/metrics";

// Precomputed valid Argon2id hash (m=65536,t=3,p=4) used for constant-time dummy verification
// without paying an Argon2 hashing cold-start penalty on every Vercel lambda boot.
const DUMMY_ARGON2_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c2FsdHlzYWx0eXNhbHQxMg$4f6N8gK7wS8yS1m3T9vR5pQ2xL4zB6nH8jC0dF3aE5g";

/**
 * Hashes a user PIN using Argon2id.
 */
async function hashByArgon(raw: string): Promise<string> {
  return argon2.hash(raw, { type: argon2.argon2id });
}

/**
 * Verifies a plaintext PIN against a stored Argon2 hash, returning `false` on malformed hashes.
 */
async function verifyByArgon(hash: string, raw: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, raw);
  } catch {
    return false;
  }
}

/**
 * Computes a hex SHA-256 digest (used for high-entropy/short-lived OTP hashes).
 */
function hashByCrypto(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

/**
 * Constant-time equality check for two hex digests.
 */
function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Progressive account lockout schedule after consecutive wrong PIN entries.
 */
function getLockDuration(attempts: number): number | null {
  if (attempts < 5) return null;
  if (attempts < 10) return 10 * 60_000; // 10 minutes
  if (attempts < 20) return 60 * 60_000; // 1 hour
  return 24 * 3_600_000; // 24 hours
}

export const authService = {
  /**
   * Registers a new buyer account. Silently returns on duplicate phone (INV-07 enumeration defense).
   */
  async signup(input: SignupInput): Promise<void> {
    const existing = await authRepo.findUserByPhone(input.phone);
    if (existing) {
      logger.warn(
        {
          event: "auth.signup_duplicate",
          phoneTail: input.phone.slice(-4),
        },
        "signup attempted on existing phone",
      );
      return;
    }

    const pinHash = await hashByArgon(input.pin);
    await authRepo.createUser(input.phone, pinHash, input.name);
    logger.info(
      {
        event: "auth.signup",
        phoneTail: input.phone.slice(-4),
      },
      "user signed up",
    );
  },

  /**
   * Authenticates a buyer/seller by phone + 4-digit PIN and mints an access + refresh token pair.
   * Side effects: Updates failed-attempt/lockout counters and inserts a `userSession` row.
   */
  async login(input: LoginInput, ip?: string, ua?: string) {
    const user = await authRepo.findUserByPhone(input.phone);
    const activeUser = user && !user.deletedAt ? user : null;

    // Constant-time Argon2 verification even when user is absent or soft-deleted
    const hash = activeUser?.pinHash ?? DUMMY_ARGON2_HASH;
    const valid = await verifyByArgon(hash, input.pin);

    if (!activeUser) {
      throw ERR.INVALID_CREDENTIALS;
    }

    if (activeUser.pinLockedUntil && activeUser.pinLockedUntil > new Date()) {
      metrics.authEvent("pin_locked");
      logger.warn(
        {
          event: "auth.pin_locked",
          userId: activeUser.id,
          ip,
        },
        "login attempted on locked account",
      );
      throw ERR.PIN_LOCKED;
    }

    if (!valid) {
      const attempts = (activeUser.pinAttempts ?? 0) + 1;
      const lockMs = getLockDuration(attempts);
      const lockedUntil = lockMs ? new Date(Date.now() + lockMs) : null;
      await authRepo.updateUserLoginAttempts(
        activeUser.id,
        attempts,
        lockedUntil,
      );

      metrics.authEvent("login_failed");
      logger.warn(
        {
          event: "auth.login_failed",
          phoneTail: input.phone.slice(-4),
          ip,
          attempts,
        },
        "login failed",
      );

      throw ERR.INVALID_CREDENTIALS;
    }

    await authRepo.updateUserLoginAttempts(activeUser.id, 0, null);
    const tokens = await tokenService.issueTokens(
      activeUser.id,
      activeUser.roles,
      ip,
      ua,
    );

    metrics.authEvent("login_success");
    logger.info(
      {
        event: "auth.login_success",
        userId: activeUser.id,
        roles: activeUser.roles,
        ip,
      },
      "login successful",
    );

    return {
      tokens,
      user: {
        id: activeUser.id,
        name: activeUser.name,
        roles: activeUser.roles,
        preferredLang: activeUser.preferredLang,
      },
    };
  },

  /**
   * Generates a CSPRNG 4-digit PIN reset OTP valid for 10 minutes.
   * Silently returns when phone is unknown or deleted so callers cannot enumerate registered numbers.
   */
  async resetPinRequest(input: ResetPinRequestInput): Promise<void> {
    const user = await authRepo.findUserByPhone(input.phone);
    if (!user || user.deletedAt) {
      logger.info(
        {
          event: "auth.otp_request_unknown_phone",
          phoneTail: input.phone.slice(-4),
        },
        "reset-pin requested for unregistered or deleted phone",
      );
      return;
    }

    const otp = crypto.randomInt(1000, 10000).toString();
    const otpHash = hashByCrypto(otp);
    await authRepo.createResetOtpRequest(
      user.phone,
      otpHash,
      new Date(Date.now() + 10 * 60_000),
    );

    logger.info(
      { event: "auth.otp_generated", phoneTail: input.phone.slice(-4) },
      process.env.NODE_ENV !== "production"
        ? `[DEV OTP] ${otp}`
        : "OTP generated",
    );
  },

  /**
   * Verifies the latest active OTP with a 3-attempt lockout, resets the Argon2 PIN hash,
   * and revokes every active session for the user.
   */
  async resetPin(input: ResetPinInput): Promise<void> {
    const record = await authRepo.findLatestActiveOtpRequest(input.phone);
    if (!record) {
      logger.warn(
        { event: "auth.otp_invalid", phoneTail: input.phone.slice(-4) },
        "no active OTP found",
      );
      throw ERR.INVALID_OTP;
    }

    if (record.attempts >= 3) {
      throw ERR.OTP_ATTEMPTS;
    }

    const suppliedHash = hashByCrypto(input.otp);
    if (!safeHexEqual(suppliedHash, record.otpHash)) {
      const nextAttempts = await authRepo.incrementOtpAttempts(record.id);
      logger.warn(
        {
          event: "auth.otp_mismatch",
          phoneTail: input.phone.slice(-4),
          attempts: nextAttempts,
        },
        "wrong reset OTP supplied",
      );
      if (nextAttempts >= 3) throw ERR.OTP_ATTEMPTS;
      throw ERR.INVALID_OTP;
    }

    const newPinHash = await hashByArgon(input.newPin);
    await authRepo.resetPin(record.id, input.phone, newPinHash);

    logger.info(
      { event: "auth.pin_reset", phoneTail: input.phone.slice(-4) },
      "PIN reset successful — all sessions revoked",
    );
  },

  /**
   * Onboards an authenticated buyer as a seller (status: `PENDING` until admin review).
   * Persists the seller's submitted pickup windows, falling back to Hindi defaults only if empty.
   */
  async registerAsSeller(userId: string, input: RegisterAsSellerInput) {
    const conflict = await authRepo.findSeller(input.storeName, input.street);
    if (conflict) throw ERR.STORE_EXISTS;

    await authRepo.createSeller(input, userId);

    if (!input.pickupWindows.length) {
      await pickupWindowService.createDefaults(userId);
    }

    logger.info(
      {
        event: "auth.seller_registered",
        userId,
        storeName: input.storeName,
      },
      "seller profile created — pending verification",
    );

    return {
      success: true,
      data: { status: "PENDING", bankVerified: false },
    };
  },

  /**
   * Fetches updated roles and preferredLang for re-issuing cookies after role promotion.
   */
  async getUpdatedUser(userId: string) {
    return authRepo.findUpdatedUser(userId);
  },
};
