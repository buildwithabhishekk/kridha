/**
 * GET /api/health
 * Probes PostgreSQL (Supabase) and Redis connectivity.
 * Returns HTTP 503 when all core dependencies are unreachable so uptime monitors alert.
 */

import { NextResponse } from "next/server";
import { prisma, withRetry } from "@/lib/db";
import { redis } from "@/lib/redis";

export async function GET() {
  const results = {
    db: "down" as "ok" | "down",
    redis: "down" as "ok" | "down",
  };

  try {
    await withRetry(() => prisma.$queryRaw`SELECT 1`);
    results.db = "ok";
  } catch {
    // Reported as "down" in response payload
  }

  try {
    await redis.ping();
    results.redis = "ok";
  } catch {
    // Reported as "down" in response payload
  }

  const overall =
    results.db === "ok" && results.redis === "ok"
      ? "ok"
      : results.db === "ok" || results.redis === "ok"
        ? "degraded"
        : "down";

  const httpStatus = overall === "down" ? 503 : 200;

  return NextResponse.json(
    {
      status: overall,
      ...results,
      timestamp: new Date().toISOString(),
    },
    { status: httpStatus },
  );
}
