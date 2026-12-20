/**
 * Independent server-side admin JWT authentication helpers for `/api/admin/*` routes.
 *
 * Why direct cookie verification instead of trusting `x-admin-id` headers:
 * - Request headers can be forged if middleware is bypassed or matcher rules drift.
 * - Verifying `kridha_admin` directly with `ADMIN_JWT_SECRET` guarantees zero header-spoofing risk.
 */

import { NextRequest } from "next/server";
import { AdminRole } from "@prisma/client";
import { ERR } from "./errors";
import { verifyAdminToken } from "./adminJwt";

// Verified platform administrator identity extracted from `kridha_admin`.
export interface RequestAdmin {
  adminId: string;
  role: AdminRole;
}

/**
 * Cryptographically verifies the `kridha_admin` cookie and returns `{ adminId, role }`.
 * Throws `401 UNAUTHENTICATED` when missing, expired, or invalid.
 */
export function getAdmin(req: NextRequest): RequestAdmin {
  const token = req.cookies.get("kridha_admin")?.value;
  if (!token) throw ERR.UNAUTHENTICATED;

  const payload = verifyAdminToken(token);
  if (
    payload.role !== AdminRole.REVIEWER &&
    payload.role !== AdminRole.SUPER_ADMIN
  ) {
    throw ERR.UNAUTHENTICATED;
  }

  return {
    adminId: payload.adminId,
    role: payload.role as AdminRole,
  };
}

/**
 * Verifies admin authentication and enforces `SUPER_ADMIN` privileges.
 * Throws `401` if unauthenticated, `403 ADMIN_FORBIDDEN` if caller is only `REVIEWER`.
 */
export function requireSuperAdmin(req: NextRequest): RequestAdmin {
  const admin = getAdmin(req);
  if (admin.role !== AdminRole.SUPER_ADMIN) throw ERR.ADMIN_FORBIDDEN;
  return admin;
}
