/**
 * JWT access token (15m HS256) + rotating SHA-256 refresh token (7d) service.
 *
 * Security invariants:
 * - Natural expiry (`expiresAt <= now`) simply fails with `401 REFRESH_TOKEN_INVALID`
 *   and NEVER triggers token-theft revocation of other devices.
 * - Reusing an already-revoked refresh token outside the 5s same-IP concurrent-tab
 *   grace window revokes the entire session `family` and emits a structured security alert.
 * - Rotation is atomic via `tokenRepo.rotateSessionAtomic` (single transaction + CAS guard).
 */

import jwt from "jsonwebtoken";
import crypto from "crypto";
import { Role } from "@prisma/client";
import { ERR } from "@/lib/errors";
import { tokenRepo } from "@/repo/token.repo";
import { logger } from "@/lib/logger";
import { metrics } from "@/lib/metrics";

// Claims embedded in short-lived HS256 access tokens.
interface JwtPayload {
  userId: string;
  roles: Role[];
}

const REFRESH_TTL_MS = 7 * 24 * 3_600_000; // 7 days
const CONCURRENT_TAB_GRACE_MS = 5_000; // 5s same-IP grace to avoid false theft lockouts

/**
 * SHA-256 hashes a 512-bit random refresh token for database storage.
 */
function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

/**
 * Signs a 15-minute HS256 access JWT carrying `userId` and `roles`.
 */
function createJwtToken(userId: string, roles: Role[]): string {
  return jwt.sign(
    { userId, roles } satisfies JwtPayload,
    process.env.JWT_SECRET!,
    { algorithm: "HS256", expiresIn: "15m" },
  );
}

/**
 * Derives a compact human-readable device label from `User-Agent`.
 */
function parseUserAgent(ua: string): string {
  if (ua.includes("Edg")) return "Edge Browser";
  if (ua.includes("Brave")) return "Brave Browser";
  if (ua.includes("Chrome")) return "Chrome Browser";
  if (ua.includes("Firefox")) return "Firefox Browser";
  if (ua.includes("Safari")) return "Safari Browser";
  if (ua.includes("Mobile")) return "Mobile Browser";
  return "Unknown Device";
}

export const tokenService = {
  /**
   * Creates a brand-new session family and returns an `{ accessToken, refreshToken }` pair.
   */
  async issueTokens(
    userId: string,
    roles: Role[],
    ip?: string,
    userAgent?: string,
  ) {
    const accessToken = createJwtToken(userId, roles);
    const raw = crypto.randomBytes(64).toString("hex");
    const family = crypto.randomUUID();
    const now = new Date();

    await tokenRepo.createSession({
      userId,
      family,
      tokenHash: hashToken(raw),
      expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
      ip,
      userAgent,
      deviceInfo: parseUserAgent(userAgent ?? ""),
      lastSeenIp: ip,
      lastSeenAt: now,
    });

    return { accessToken, refreshToken: raw };
  },

  /**
   * Atomically rotates a valid refresh token and returns fresh cookies + that user's `preferredLang`.
   * Side effects: Consumes old token row, inserts successor row in same family, or revokes
   * the compromised family if genuine token reuse is detected.
   */
  async rotateTokens(raw: string, ip?: string) {
    const now = new Date();
    const hash = hashToken(raw);
    const existing = await tokenRepo.getStoredSessionByHash(hash);

    if (!existing) {
      throw ERR.REFRESH_TOKEN_INVALID;
    }

    // Soft-deleted account can never refresh a session
    if (existing.user.deletedAt) {
      await tokenRepo.revokeSessionByUserId(existing.userId);
      throw ERR.REFRESH_TOKEN_INVALID;
    }

    // 1. Check natural expiration FIRST — expired tokens are NOT token theft
    if (existing.expiresAt <= now) {
      logger.info(
        { event: "auth.refresh_expired", userId: existing.userId },
        "refresh token naturally expired",
      );
      throw ERR.REFRESH_TOKEN_INVALID;
    }

    // 2. Already revoked -> distinguish benign 5s same-IP parallel-tab race from real token theft
    if (existing.revoked) {
      const msSinceLastSeen = existing.lastSeenAt
        ? now.getTime() - existing.lastSeenAt.getTime()
        : Number.POSITIVE_INFINITY;
      const sameIpRace =
        Boolean(ip && existing.lastSeenIp && ip === existing.lastSeenIp) &&
        msSinceLastSeen <= CONCURRENT_TAB_GRACE_MS;

      if (sameIpRace) {
        logger.warn(
          {
            event: "auth.refresh_concurrent_race",
            userId: existing.userId,
            family: existing.family,
          },
          "concurrent same-IP refresh collision within grace window — rejecting duplicate cleanly",
        );
        throw ERR.REFRESH_TOKEN_INVALID;
      }

      // Genuine reuse of a rotated/revoked token -> revoke the entire session family
      metrics.authEvent("token_theft");
      await tokenRepo.revokeSessionByFamily(existing.family);
      logger.error(
        {
          event: "security.token_theft",
          userId: existing.userId,
          family: existing.family,
          ip,
        },
        "CRITICAL: refresh token reuse detected — session family revoked",
      );
      throw ERR.REFRESH_TOKEN_INVALID;
    }

    if (ip && existing.lastSeenIp && existing.lastSeenIp !== ip) {
      logger.warn(
        {
          event: "security.ip_change_on_refresh",
          userId: existing.userId,
          originalIp: existing.lastSeenIp,
          newIp: ip,
        },
        "IP changed on token refresh",
      );
    }

    // 3. Atomic CAS rotation: consume existing row & insert replacement in one transaction
    const newRaw = crypto.randomBytes(64).toString("hex");
    const rotated = await tokenRepo.rotateSessionAtomic(existing.id, now, {
      userId: existing.userId,
      family: existing.family,
      tokenHash: hashToken(newRaw),
      expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
      ip: existing.ipAddress ?? ip,
      userAgent: existing.userAgent ?? undefined,
      deviceInfo: existing.deviceInfo ?? undefined,
      lastSeenIp: ip ?? existing.lastSeenIp ?? undefined,
      lastSeenAt: now,
    });

    if (!rotated) {
      // Lost CAS race to another simultaneous refresh request
      throw ERR.REFRESH_TOKEN_INVALID;
    }

    const accessToken = createJwtToken(existing.userId, existing.user.roles);
    const lang = existing.user.preferredLang ?? "hi";

    return { accessToken, refreshToken: newRaw, lang };
  },

  /**
   * Revokes a single refresh token on device logout.
   */
  async revokeOne(raw: string): Promise<void> {
    await tokenRepo.revokeSessionByHash(hashToken(raw));
  },

  /**
   * Revokes all refresh sessions for a user across every device.
   */
  async revokeAll(userId: string): Promise<void> {
    await tokenRepo.revokeSessionByUserId(userId);
  },
};
