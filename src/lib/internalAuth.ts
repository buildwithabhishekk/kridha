/**
 * Constant-time Bearer token authentication for internal operational routes
 * (`/api/internal/health`, `/api/internal/chaos`).
 */

import crypto from "crypto";

/**
 * Verifies an `Authorization: Bearer <token>` header against `expectedToken`
 * using `crypto.timingSafeEqual`. Never throws on missing headers or length mismatches.
 */
export function verifyBearerToken(
  req: Request,
  expectedToken: string | undefined,
): boolean {
  const secret = expectedToken?.trim();
  if (!secret) return false;

  const authHeader = req.headers.get("authorization");
  if (!authHeader) return false;

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const received = Buffer.from(authHeader.trim(), "utf8");
  if (expected.length !== received.length) return false;

  return crypto.timingSafeEqual(expected, received);
}
