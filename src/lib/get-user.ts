/**
 * Server-side user JWT verification helpers for `/api/*` route handlers.
 *
 * Security invariants:
 * - Always verifies the `kridha_access` cookie cryptographically inside each route handler
 *   (defense-in-depth independent of `src/proxy.ts`).
 * - `requireRole` preserves `401 UNAUTHENTICATED` when tokens are missing/expired so the
 *   Axios client interceptor can transparently refresh instead of failing with `403`.
 */

import { NextRequest } from "next/server";
import { Role } from "@prisma/client";
import jwt, { JwtPayload } from "jsonwebtoken";
import { AppError, ERR } from "./errors";
import { logger } from "./logger";

// Authenticated buyer/seller identity extracted from `kridha_access`.
export interface RequestUser {
  userId: string;
  roles: Role[];
}

/**
 * Verifies the `kridha_access` HS256 JWT cookie and returns `{ userId, roles }`.
 * Throws `401 UNAUTHENTICATED` when missing, malformed, or expired.
 */
export async function getUser(req: NextRequest): Promise<RequestUser> {
  try {
    const token = req.cookies.get("kridha_access")?.value;
    if (!token) throw ERR.UNAUTHENTICATED;

    const payload = jwt.verify(token, process.env.JWT_SECRET!, {
      algorithms: ["HS256"],
    }) as JwtPayload;

    if (!payload || typeof payload !== "object" || !payload.userId) {
      throw ERR.UNAUTHENTICATED;
    }

    return {
      userId: String(payload.userId),
      roles: Array.isArray(payload.roles) ? (payload.roles as Role[]) : [],
    };
  } catch {
    logger.warn(
      {
        event: "auth.get_user_failed",
        path: req.nextUrl.pathname,
      },
      "unauthenticated request",
    );
    throw ERR.UNAUTHENTICATED;
  }
}

/**
 * Verifies authentication AND ensures the caller possesses `role` (or `ADMIN`).
 * - Missing/expired token -> throws `401 UNAUTHENTICATED`.
 * - Valid token without required role -> throws `403 FORBIDDEN`.
 */
export async function requireRole(
  req: NextRequest,
  role: Role,
): Promise<RequestUser> {
  const user = await getUser(req);

  if (!user.roles.includes(role) && !user.roles.includes(Role.ADMIN)) {
    logger.warn(
      {
        event: "auth.forbidden",
        userId: user.userId,
        requiredRole: role,
        path: req.nextUrl.pathname,
      },
      "forbidden - insufficient role",
    );
    throw ERR.FORBIDDEN;
  }

  return user;
}

// Re-export AppError check helper for clarity when callers inspect auth errors.
export function isAuthError(err: unknown): err is AppError {
  return err instanceof AppError && err.statusCode === 401;
}
