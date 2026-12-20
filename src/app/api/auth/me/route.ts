/**
 * GET /api/auth/me
 * Public session probe used by `useAuth()` across both public and protected pages.
 *
 * Why this endpoint instead of calling `/api/users/me` on public pages:
 * - Mounted under `/api/auth/*`, so browsers send BOTH `kridha_access` and `kridha_refresh`.
 * - Anonymous visitors (no cookies) receive `200 { data: null, canRefresh: false }` —
 *   eliminating 401 console spam and unnecessary `/api/auth/refresh` round-trips.
 * - Logged-in users whose 15m access cookie expired receive `{ data: null, canRefresh: true }`
 *   so `useAuth()` performs exactly one silent refresh and loads the fresh user profile.
 */

import { NextRequest, NextResponse } from "next/server";
import jwt, { JwtPayload } from "jsonwebtoken";
import { userService } from "@/services/user.service";

export async function GET(req: NextRequest) {
  const accessToken = req.cookies.get("kridha_access")?.value;
  const hasRefresh = Boolean(req.cookies.get("kridha_refresh")?.value);

  if (accessToken) {
    try {
      const payload = jwt.verify(accessToken, process.env.JWT_SECRET!, {
        algorithms: ["HS256"],
      }) as JwtPayload;

      if (payload && typeof payload === "object" && payload.userId) {
        const user = await userService.getUserById(String(payload.userId));
        if (user) {
          return NextResponse.json({
            success: true,
            data: user,
            canRefresh: false,
          });
        }
      }
    } catch {
      // Access token expired or invalid — fall through to `canRefresh` signal
    }
  }

  return NextResponse.json({
    success: true,
    data: null,
    canRefresh: hasRefresh,
  });
}
