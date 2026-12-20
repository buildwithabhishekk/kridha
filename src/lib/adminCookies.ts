/**
 * Admin session cookie (`kridha_admin`) helpers.
 * Uses `path: "/"` on BOTH set and clear so `(admin)/layout.tsx` (SSR pages) and
 * `/api/admin/*` route handlers share the exact same cookie scope and logout always works.
 */

import { NextResponse } from "next/server";

const IS_PROD = process.env.NODE_ENV === "production";

/**
 * Sets the 2-hour `HttpOnly` admin JWT cookie on successful admin login.
 */
export function setAdminCookie(res: NextResponse, token: string): void {
  res.cookies.set("kridha_admin", token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 2,
  });
}

/**
 * Clears the `kridha_admin` cookie using the exact same `path: "/"` scope used when setting it.
 */
export function clearAdminCookie(res: NextResponse): void {
  res.cookies.set("kridha_admin", "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
}
