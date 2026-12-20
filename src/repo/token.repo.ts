/**
 * Session persistence layer (`userSession` table) for rotating refresh tokens.
 *
 * Security invariants:
 * - Raw refresh tokens are never persisted — only SHA-256 digests (`tokenHash`).
 * - `rotateSessionAtomic` uses a conditional `updateMany({ where: { id, revoked: false } })`
 *   inside one DB transaction so two parallel tab refreshes cannot both mint tokens.
 */

import { prisma } from "@/lib/db";

// Metadata captured when creating or rotating a refresh session row.
export interface CreateSessionInput {
  userId: string;
  family: string;
  tokenHash: string;
  expiresAt: Date;
  ip?: string;
  userAgent?: string;
  deviceInfo?: string;
  lastSeenIp?: string;
  lastSeenAt?: Date;
}

export const tokenRepo = {
  /**
   * Loads a stored session by SHA-256 `tokenHash` along with its owning user's roles,
   * preferred language, and soft-delete status in one query.
   */
  async getStoredSessionByHash(tokenHash: string) {
    return prisma.userSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            roles: true,
            preferredLang: true,
            deletedAt: true,
          },
        },
      },
    });
  },

  /**
   * Inserts a new refresh session row.
   */
  async createSession(input: CreateSessionInput) {
    return prisma.userSession.create({
      data: {
        tokenHash: input.tokenHash,
        userId: input.userId,
        family: input.family,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        deviceInfo: input.deviceInfo,
        lastSeenIp: input.lastSeenIp,
        lastSeenAt: input.lastSeenAt,
        expiresAt: input.expiresAt,
      },
    });
  },

  /**
   * Atomically consumes (revokes) an active session row and inserts its successor in the same family.
   * Returns `false` if another concurrent refresh already consumed `sessionId` (optimistic CAS).
   */
  async rotateSessionAtomic(
    sessionId: string,
    now: Date,
    nextSession: CreateSessionInput,
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const consumed = await tx.userSession.updateMany({
        where: {
          id: sessionId,
          revoked: false,
          expiresAt: { gt: now },
        },
        data: {
          revoked: true,
          lastSeenIp: nextSession.lastSeenIp,
          lastSeenAt: now,
        },
      });

      if (consumed.count === 0) return false;

      await tx.userSession.create({
        data: {
          tokenHash: nextSession.tokenHash,
          userId: nextSession.userId,
          family: nextSession.family,
          ipAddress: nextSession.ip,
          userAgent: nextSession.userAgent,
          deviceInfo: nextSession.deviceInfo,
          lastSeenIp: nextSession.lastSeenIp,
          lastSeenAt: now,
          expiresAt: nextSession.expiresAt,
        },
      });

      return true;
    });
  },

  /**
   * Revokes all sessions sharing the compromised token `family` without kicking unrelated devices.
   */
  async revokeSessionByFamily(family: string) {
    await prisma.userSession.updateMany({
      where: { family },
      data: { revoked: true },
    });
  },

  /**
   * Revokes a single session by its hashed refresh token (standard single-device logout).
   */
  async revokeSessionByHash(tokenHash: string) {
    await prisma.userSession.updateMany({
      where: { tokenHash },
      data: { revoked: true },
    });
  },

  /**
   * Revokes every active session belonging to `userId` (logout-all, PIN reset, account deletion).
   */
  async revokeSessionByUserId(userId: string) {
    await prisma.userSession.updateMany({
      where: { userId },
      data: { revoked: true },
    });
  },
};
