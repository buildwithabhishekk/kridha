/**
 * GET /api/metrics
 * Exposes Prometheus 0.0.4 text exposition format (`text/plain; version=0.0.4`).
 *
 * Deployment note:
 * - In local Docker dev, Prometheus + Alertmanager can scrape this endpoint directly.
 * - In Vercel production, primary metrics delivery uses OTLP/HTTP push (`flushMetricsOtlp`)
 *   via `after()`, while this endpoint stays protected behind constant-time Bearer auth
 *   (`METRICS_SECRET` or `CRON_SECRET`) for ad-hoc diagnostics.
 */

import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { formatPrometheusText } from "@/lib/metrics";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.METRICS_SECRET ?? process.env.CRON_SECRET;

  // Allow unauthenticated local scraping in development when METRICS_SECRET is unset
  if (process.env.NODE_ENV !== "production" && !process.env.METRICS_SECRET) {
    return true;
  }

  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !auth) return false;

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const received = Buffer.from(auth, "utf8");
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      { success: false, code: "UNAUTHENTICATED", message: "Unauthorized" },
      { status: 401 },
    );
  }

  return new NextResponse(formatPrometheusText(), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
