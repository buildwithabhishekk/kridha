/**
 * Live HTTP access-control & RBAC security regression suite.
 *
 * Prerequisites:
 *   1. Docker Postgres & Redis running + `npx prisma db seed` executed
 *   2. App server running in another terminal (`npm run dev` or `npm run start`)
 *   3. Run: `npm run test:security`
 */

import { describe, it, expect, beforeAll } from "@jest/globals";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";

const PROTECTED_ROUTES = [
  // Seller-only routes
  { method: "GET", path: "/api/products/mine", role: "SELLER" },
  { method: "POST", path: "/api/products/mine", role: "SELLER" },
  { method: "GET", path: "/api/pickup-windows", role: "SELLER" },
  { method: "POST", path: "/api/pickup-windows", role: "SELLER" },
  { method: "GET", path: "/api/sellers/profile", role: "SELLER" },
  { method: "PATCH", path: "/api/sellers/profile", role: "SELLER" },

  // Buyer-only routes
  { method: "GET", path: "/api/cart", role: "BUYER" },
  { method: "POST", path: "/api/cart/checkout", role: "BUYER" },
  { method: "GET", path: "/api/saved", role: "BUYER" },

  // Any authenticated user
  { method: "GET", path: "/api/users/me", role: "ANY" },
  { method: "GET", path: "/api/orders", role: "ANY" },
  { method: "GET", path: "/api/notifications", role: "ANY" },

  // Admin-only routes
  { method: "GET", path: "/api/admin/sellers", role: "ADMIN" },
  { method: "PATCH", path: "/api/admin/sellers/test-id", role: "ADMIN" },

  // Cron route (Bearer CRON_SECRET required)
  { method: "GET", path: "/api/cron/expire-orders", role: "CRON" },
];

function extractAccessCookie(res: Response): string {
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/);
  const access = setCookies.find((c) => c.trim().startsWith("kridha_access="));
  if (!access) {
    throw new Error(`Missing kridha_access cookie (login status ${res.status})`);
  }
  return access.trim().split(";")[0];
}

beforeAll(async () => {
  try {
    const res = await fetch(`${BASE}/api/health`);
    if (!res.ok && res.status !== 503) {
      throw new Error(`Unexpected health status ${res.status}`);
    }
  } catch {
    throw new Error(
      `Security tests require a running server at ${BASE}. ` +
        `Start "npm run dev" in another terminal (with Docker Postgres running + seeded), ` +
        `or run "npm run test:unit" for offline unit tests.`,
    );
  }
}, 15_000);

describe("Access Control — unauthenticated requests", () => {
  for (const route of PROTECTED_ROUTES) {
    it(`${route.method} ${route.path} returns 401 without credentials`, async () => {
      const res = await fetch(`${BASE}${route.path}`, {
        method: route.method,
        headers: { "Content-Type": "application/json" },
      });
      expect(res.status).toBe(401);
    });
  }
});

describe("Access Control — role & surface isolation", () => {
  it("Buyer (9876540099) receives 403 on seller-only route", async () => {
    const loginRes = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "9876540099", pin: "1234" }),
    });
    expect(loginRes.status).toBe(200);

    const cookie = extractAccessCookie(loginRes);
    const sellerRes = await fetch(`${BASE}/api/products/mine`, {
      method: "GET",
      headers: { Cookie: cookie },
    });
    expect(sellerRes.status).toBe(403);
  });

  it("Verified Seller (9876540001) cannot access admin routes without kridha_admin cookie", async () => {
    const loginRes = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "9876540001", pin: "1234" }),
    });
    expect(loginRes.status).toBe(200);

    const cookie = extractAccessCookie(loginRes);
    const adminRes = await fetch(`${BASE}/api/admin/sellers`, {
      method: "GET",
      headers: { Cookie: cookie },
    });
    // Isolated admin surface requires `kridha_admin` signed with ADMIN_JWT_SECRET
    expect(adminRes.status).toBe(401);
  });
});
