/**
 * Constant-time Bearer token verifier for `/api/cron/*` endpoints.
 * Enforced inside route handlers as defense-in-depth alongside `src/proxy.ts`.
 */

import crypto from "crypto";
import { NextRequest } from "next/server";
import { ERR } from "@/lib/errors";

export function verifyCronAuth(req: NextRequest): void {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !auth) throw ERR.UNAUTHENTICATED;

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const received = Buffer.from(auth, "utf8");

  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    throw ERR.UNAUTHENTICATED;
  }
}
