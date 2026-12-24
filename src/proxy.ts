/**
 * Next.js 16 Proxy Gatekeeper (`src/proxy.ts`).
 *
 * Responsibilities:
 * 1. Page-level cookie gate for protected buyer/seller/admin pages (fast redirect before SSR).
 * 2. Constant-time Bearer token check for `/api/cron/*`.
 * 3. Separate `/api/admin/*` rate limiting + `kridha_admin` JWT verification.
 * 4. 3-layer rate limiting (per-IP, per-account login stuffing, global auth DDoS).
 * 5. Protected `/api/*` JWT verification — ALWAYS returns `401 UNAUTHENTICATED` on expired
 *    access tokens (never a 307 redirect to `/api/auth/refresh`) so the Axios client interceptor
 *    cleanly refreshes once and replays queued requests.
 */

import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { logger } from "@/lib/logger";
import { limiters } from "@/lib/rateLimiter";
import { metrics } from "@/lib/metrics";
import { recordTelemetry } from "@/lib/telemetry";

// Claims embedded in `kridha_access` JWT.
interface JwtPayload {
  userId: string;
  roles: string[];
}

// Claims embedded in `kridha_admin` JWT.
interface AdminJwtPayload {
  adminId: string;
  role: string;
  type: "admin";
}

const PUBLIC_EXACT = new Set([
  "/api/auth/signup",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/refresh",
  "/api/auth/reset-pin-request",
  "/api/auth/reset-pin",
  "/api/auth/me",
  "/api/health",
  "/api/metrics",
  "/api/webhooks/razorpay",
  "/api/pincode",
  "/api/admin/auth/login",
]);

// Explicitly excludes `/api/products/mine` (seller-only route).
const PUBLIC_GET_PATTERNS = [
  /^\/api\/products$/,
  /^\/api\/products\/deals$/,
  /^\/api\/products\/(?!mine(?:\/|$))[^\/]+$/,
  /^\/api\/sellers\/(?!profile(?:\/|$)|payouts(?:\/|$))[^\/]+$/,
  /^\/api\/reviews$/,
];

const AUTH_PATHS = new Set([
  "/api/auth/signup",
  "/api/auth/login",
  "/api/auth/reset-pin-request",
  "/api/auth/reset-pin",
]);

const PROTECTED_USER_PAGES = [
  "/cart",
  "/checkout",
  "/pay",
  "/orders",
  "/profile",
  "/seller",
  "/saved",
];

/**
 * Extracts the client IP from Vercel/proxy headers (`x-forwarded-for` first hop or `x-real-ip`)
 * so users behind proxies do not collide in a shared `"127.0.0.1"` rate-limit bucket.
 */
function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstHop = forwarded.split(",")[0]?.trim();
    if (firstHop) return firstHop;
  }
  return req.headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

/**
 * Constant-time string equality check using UTF-8 buffers to avoid timing leaks.
 */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Returns a standard 401 JSON envelope for unauthenticated API requests.
 */
function unauthenticated() {
  return NextResponse.json(
    {
      success: false,
      code: "UNAUTHENTICATED",
      message: "Please login to continue.",
    },
    { status: 401 },
  );
}

/**
 * Returns a standard 429 JSON envelope with `X-RateLimit-Remaining`.
 */
function rateLimited(remaining: number) {
  return NextResponse.json(
    {
      success: false,
      code: "RATE_LIMITED",
      message: "Too many requests. Try again later.",
    },
    { status: 429, headers: { "X-RateLimit-Remaining": String(remaining) } },
  );
}

/**
 * Main Next.js 16 proxy entrypoint guarding matched pages and all `/api/*` endpoints.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // 0a. Admin pages — require valid `kridha_admin` cookie (except `/admin/login`)
  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    const adminToken = req.cookies.get("kridha_admin")?.value;
    if (!adminToken) {
      return NextResponse.redirect(new URL("/admin/login", req.url));
    }
    try {
      const payload = jwt.verify(adminToken, process.env.ADMIN_JWT_SECRET!, {
        algorithms: ["HS256"],
      }) as AdminJwtPayload;
      if (payload.type !== "admin") {
        return NextResponse.redirect(new URL("/admin/login", req.url));
      }
      return NextResponse.next();
    } catch {
      return NextResponse.redirect(new URL("/admin/login", req.url));
    }
  }

  // 0b. Protected buyer/seller pages — allow valid access cookie OR active refresh cookie
  //     (when access cookie expired after 15m, let the page mount so Axios refreshes silently)
  if (PROTECTED_USER_PAGES.some((p) => pathname.startsWith(p))) {
    const accessToken = req.cookies.get("kridha_access")?.value;
    const hasRefresh =
      Boolean(req.cookies.get("kridha_refresh")?.value) ||
      req.cookies.get("kridha_has_session")?.value === "1";

    if (accessToken) {
      try {
        jwt.verify(accessToken, process.env.JWT_SECRET!, {
          algorithms: ["HS256"],
        });
        return NextResponse.next();
      } catch {
        if (hasRefresh) return NextResponse.next();
      }
    } else if (hasRefresh) {
      return NextResponse.next();
    }

    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("redirect", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  // Non-API pages (including `/admin/login`) must never fall through to the `/api/*` JSON auth gate
  if (!pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // 1. Cron routes — constant-time secret check, no IP rate limit
  if (pathname.startsWith("/api/cron/")) {
    const secret = process.env.CRON_SECRET;
    const auth = req.headers.get("authorization") ?? "";
    if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
      return unauthenticated();
    }
    return NextResponse.next();
  }

  // 1b. Internal operational routes — enforce own constant-time Bearer auth, skip user/admin/IP limiters
  if (pathname === "/api/internal/health" || pathname === "/api/internal/chaos") {
    return NextResponse.next();
  }

  const ip = getClientIp(req);

  // 2. Admin API routes — completely isolated auth & rate-limit surface
  if (pathname.startsWith("/api/admin/")) {
    if (pathname === "/api/admin/auth/login") {
      try {
        const { success, remaining } = await limiters.adminAuthLimiter.limit(
          `admin_login:${ip}`,
        );
        if (!success) {
          metrics.rateLimitHit("admin");
          logger.warn(
            { event: "security.rate_limited", ip, path: pathname },
            "admin rate limited",
          );
          return rateLimited(remaining);
        }
      } catch (err) {
        metrics.redisError("ratelimit");
        void recordTelemetry("redis_errors");
        logger.error({ err }, "Admin rate limiter failed — fail open");
      }
      return NextResponse.next();
    }

    if (pathname === "/api/admin/auth/logout") {
      return NextResponse.next();
    }

    const adminToken = req.cookies.get("kridha_admin")?.value;
    if (!adminToken) return unauthenticated();

    try {
      const payload = jwt.verify(adminToken, process.env.ADMIN_JWT_SECRET!, {
        algorithms: ["HS256"],
      }) as AdminJwtPayload;
      if (payload.type !== "admin") return unauthenticated();
      return NextResponse.next();
    } catch {
      logger.warn(
        { event: "security.admin_auth_failed", path: pathname },
        "invalid admin token",
      );
      return unauthenticated();
    }
  }

  // 3. Layer 1 — Per-IP rate limiting (all API routes except webhook & cron)
  if (pathname !== "/api/webhooks/razorpay") {
    const limiter =
      pathname === "/api/auth/refresh"
        ? limiters.refreshLimiter
        : AUTH_PATHS.has(pathname)
          ? limiters.authLimiter
          : limiters.generalLimiter;

    try {
      const { success, remaining } = await limiter.limit(
        `ip:${pathname}:${ip}`,
      );
      if (!success) {
        metrics.rateLimitHit("ip");
        logger.warn(
          { event: "security.rate_limited_ip", ip, path: pathname, layer: 1 },
          "IP rate limited",
        );
        return rateLimited(remaining);
      }
    } catch (err) {
      metrics.redisError("ratelimit");
      void recordTelemetry("redis_errors");
      logger.error(
        { err, path: pathname },
        "Rate limiter layer 1 failed — fail open",
      );
    }
  }

  // 4. Layer 2 — Per-account credential stuffing protection on login
  if (pathname === "/api/auth/login" && req.method === "POST") {
    try {
      const body = await req
        .clone()
        .json()
        .catch(() => ({}));
      const phone = body?.phone as string | undefined;

      if (phone && typeof phone === "string") {
        const normalizedPhone = phone.replace(/\D/g, "");
        const accountKey =
          "account:" +
          crypto.createHash("sha256").update(normalizedPhone).digest("hex");
        const { success } = await limiters.accountLimiter.limit(accountKey);

        if (!success) {
          metrics.rateLimitHit("account");
          logger.warn(
            {
              event: "security.rate_limited_account",
              phoneTail: phone.slice(-4),
              ip,
              layer: 2,
            },
            "Account rate limited — possible credential stuffing",
          );
          return rateLimited(0);
        }
      }
    } catch (err) {
      metrics.redisError("ratelimit");
      void recordTelemetry("redis_errors");
      logger.error({ err }, "Rate limiter layer 2 failed — fail open");
    }
  }

  // 5. Layer 3 — Global auth DDoS circuit breaker
  if (AUTH_PATHS.has(pathname)) {
    try {
      const { success } = await limiters.globalAuthLimiter.limit("global:auth");
      if (!success) {
        metrics.rateLimitHit("global");
        logger.error(
          {
            event: "security.global_auth_rate_limited",
            ip,
            path: pathname,
            layer: 3,
          },
          "CRITICAL: global auth rate limit exceeded",
        );
        return rateLimited(0);
      }
    } catch (err) {
      metrics.redisError("ratelimit");
      void recordTelemetry("redis_errors");
      logger.error({ err }, "Rate limiter layer 3 failed — fail open");
    }
  }

  // 6. Public exact routes
  if (PUBLIC_EXACT.has(pathname)) return NextResponse.next();

  // 7. Public GET routes (optional auth handled inside route handler via getOptionalUser)
  const isPublicGet =
    req.method === "GET" && PUBLIC_GET_PATTERNS.some((r) => r.test(pathname));
  if (isPublicGet) return NextResponse.next();

  // 8. Protected API routes — require valid `kridha_access` cookie.
  //    Return 401 (never 307 redirect) so Axios single-flight refresh handles expiry cleanly.
  const token = req.cookies.get("kridha_access")?.value;
  if (!token) return unauthenticated();

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!, {
      algorithms: ["HS256"],
    }) as JwtPayload;
    if (!payload?.userId) return unauthenticated();
    return NextResponse.next();
  } catch {
    logger.warn(
      { event: "security.auth_failed", path: pathname },
      "invalid or expired user access token",
    );
    return unauthenticated();
  }
}

export const config = {
  matcher: [
    "/api/:path*",
    "/admin/:path*",
    "/cart/:path*",
    "/checkout/:path*",
    "/pay/:path*",
    "/orders/:path*",
    "/profile/:path*",
    "/seller/:path*",
    "/saved/:path*",
  ],
};
