/**
 * GET /api/health
 * Probes PostgreSQL (Supabase) and Redis connectivity.
 * Returns HTTP 503 when all core dependencies are unreachable so uptime monitors alert.
 */

import { NextResponse } from "next/server";
import { prisma, withRetry } from "@/lib/db";
import { redis } from "@/lib/redis";
import { metrics } from "@/lib/metrics";
import { withLogger } from "@/lib/withLogger";

export const dynamic = "force-dynamic";

export const GET = withLogger(async () => {
  const results = {
    db: "down" as "ok" | "down",
    redis: "down" as "ok" | "down",
  };

  try {
    await withRetry(() => prisma.$queryRaw`SELECT 1`);
    results.db = "ok";
  } catch {
    metrics.dbError("health", "connection");
  }

  try {
    await redis.ping();
    results.redis = "ok";
  } catch {
    metrics.redisError("health");
  }

  metrics.dependencyUp("postgres", results.db === "ok");
  metrics.dependencyUp("redis", results.redis === "ok");

  // PostgreSQL is mandatory (system of record); Redis is fail-open (degraded, 200)
  const overall =
    results.db === "down"
      ? "down"
      : results.redis === "ok"
        ? "ok"
        : "degraded";

  const httpStatus = overall === "down" ? 503 : 200;

  return NextResponse.json(
    {
      status: overall,
      ...results,
      timestamp: new Date().toISOString(),
    },
    {
      status: httpStatus,
      headers: { "Cache-Control": "no-store" },
    },
  );
}, "system.health");
