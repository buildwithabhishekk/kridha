/**
 * Cookie helpers for buyer/seller authentication sessions.
 *
 * Security invariants:
 * - `kridha_access` and `kridha_refresh` are `HttpOnly` + `SameSite=Lax` + `Secure` (in prod).
 * - `kridha_refresh` is path-scoped to `/api/auth` so it is never sent on regular API calls.
 * - `kridha_access_exp` is non-HttpOnly (epoch seconds) for proactive client refresh timers
 *   and MUST be cleared alongside auth cookies on logout.
 */

import { NextResponse } from "next/server";

const IS_PROD = process.env.NODE_ENV === "production";

// Access + refresh token pair minted by `tokenService`.
interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

/**
 * Sets all auth and locale cookies on login, refresh, or seller-role upgrade.
 * Side effects: Mutates `Set-Cookie` headers on `res`.
 */
export function setAuthCookies(
  res: NextResponse,
  tokens: TokenPair,
  preferredLang: string,
): void {
  res.cookies.set("kridha_access", tokens.accessToken, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 15,
  });

  res.cookies.set("kridha_refresh", tokens.refreshToken, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 60 * 60 * 24 * 7,
  });

  // Not HttpOnly — next-intl client components read locale directly
  res.cookies.set("kridha_lang", preferredLang === "en" ? "en" : "hi", {
    httpOnly: false,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  const accessExp = Math.floor(Date.now() / 1000) + 15 * 60;
  res.cookies.set("kridha_access_exp", String(accessExp), {
    httpOnly: false,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 15,
  });

  // Non-sensitive 7-day presence flag visible to proxy.ts on protected page routes
  // (since `kridha_refresh` is strictly path-scoped to `/api/auth`).
  res.cookies.set("kridha_has_session", "1", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

/**
 * Expires every user auth cookie (including `kridha_access_exp`) so browser timers
 * and middleware immediately treat the session as logged out.
 */
export function clearAuthCookies(res: NextResponse): void {
  res.cookies.set("kridha_access", "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  res.cookies.set("kridha_refresh", "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 0,
    path: "/api/auth",
  });
  res.cookies.set("kridha_access_exp", "", {
    httpOnly: false,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  res.cookies.set("kridha_has_session", "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  res.cookies.set("kridha_lang", "", {
    httpOnly: false,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
}
