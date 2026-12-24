/**
 * Protected deep-health endpoint polled by AWS EventBridge + Lambda synthetic monitor
 * for external Incident Management System (IMS) integration.
 *
 * Design:
 * - Constant-time Bearer token check (`INTERNAL_HEALTH_TOKEN`).
 * - Runs PostgreSQL, Redis, and read-only Razorpay probes in parallel with timeout guards.
 * - Reads cross-lambda rolling 1–2m telemetry & active chaos rules via raw Redis
 *   (so `redis: down` chaos never breaks telemetry/chaos inspection).
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { redisPing } from "@/lib/redis";
import { getRazorPay } from "@/lib/razorpay";
import { verifyBearerToken } from "@/lib/internalAuth";
import {
  createChaosError,
  getAllChaosRules,
  sleep,
  type ChaosRule,
} from "@/lib/chaos";
import { getTelemetrySnapshot } from "@/lib/telemetry";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

type ServiceStatus = "ok" | "degraded" | "down";

interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  error: string | null;
}

const DEFAULT_PROBE_TIMEOUT_MS = 3_000;
const NO_STORE = { "Cache-Control": "no-store" };

function computeProbeTimeoutMs(rule?: ChaosRule): number {
  if (rule?.mode === "latency" && rule.delayMs) {
    // Allow injected latency + live RTT to complete cleanly as "degraded" instead of timing out as "down"
    return Math.max(DEFAULT_PROBE_TIMEOUT_MS, Math.min(7_000, rule.delayMs + 2_500));
  }
  return DEFAULT_PROBE_TIMEOUT_MS;
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 200);
  return String(err).slice(0, 200);
}

function formatActiveChaos(rule?: ChaosRule) {
  if (!rule) return null;
  return {
    mode: rule.mode,
    delayMs: rule.delayMs ?? null,
    scope: rule.scope,
    expiresAt: rule.expiresAt,
  };
}

async function runTimedProbe(
  fn: () => Promise<unknown>,
  timeoutMs: number,
): Promise<ProbeResult> {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Probe timed out after ${timeoutMs}ms`)),
          timeoutMs,
        );
      }),
    ]);
    return {
      ok: true,
      latencyMs: Date.now() - start,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: formatError(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  if (!verifyBearerToken(req, process.env.INTERNAL_HEALTH_TOKEN)) {
    return NextResponse.json(
      { success: false, code: "UNAUTHENTICATED", message: "Unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  const [activeRules, telemetry] = await Promise.all([
    getAllChaosRules(),
    getTelemetrySnapshot(),
  ]);

  const dbRule = activeRules.db;
  const redisRule = activeRules.redis;
  const paymentsRule = activeRules.payments;
  const apiRule = activeRules.api;

  const [dbSettled, redisSettled, paymentsSettled] = await Promise.allSettled([
    // 1. Database probe (bypasses withRetry; honors both `all` and `health_only` chaos without double-sleep)
    runTimedProbe(async () => {
      if (dbRule?.scope === "health_only") {
        if (dbRule.mode === "down") {
          throw createChaosError("CHAOS_DB_DOWN: Can't reach database server", {
            code: "P1001",
          });
        }
        if (dbRule.mode === "latency" && dbRule.delayMs) {
          await sleep(dbRule.delayMs);
        }
      }
      await prisma.$queryRaw`SELECT 1`;
    }, computeProbeTimeoutMs(dbRule)),

    // 2. Redis probe (redisPing honors both `all` and `health_only` chaos)
    runTimedProbe(async () => {
      await redisPing();
    }, computeProbeTimeoutMs(redisRule)),

    // 3. Payments probe (read-only Razorpay orders.all; honors `all` and `health_only` chaos)
    runTimedProbe(async () => {
      const rz = getRazorPay();
      await rz.orders.all({ count: 1 });
    }, computeProbeTimeoutMs(paymentsRule)),
  ]);

  const dbProbe: ProbeResult =
    dbSettled.status === "fulfilled"
      ? dbSettled.value
      : { ok: false, latencyMs: 0, error: formatError(dbSettled.reason) };

  const redisProbe: ProbeResult =
    redisSettled.status === "fulfilled"
      ? redisSettled.value
      : { ok: false, latencyMs: 0, error: formatError(redisSettled.reason) };

  const paymentsProbe: ProbeResult =
    paymentsSettled.status === "fulfilled"
      ? paymentsSettled.value
      : { ok: false, latencyMs: 0, error: formatError(paymentsSettled.reason) };

  // Compute per-service statuses using thresholds calibrated for Vercel iad1 <-> Supabase ap-south-1
  const apiStatus: ServiceStatus =
    apiRule?.mode === "down"
      ? "down"
      : telemetry.api_5xx >= 3 ||
          telemetry.api_slow >= 5 ||
          apiRule?.mode === "latency" ||
          apiRule?.mode === "error_spike"
        ? "degraded"
        : "ok";

  const dbStatus: ServiceStatus =
    !dbProbe.ok || dbRule?.mode === "down"
      ? "down"
      : dbProbe.latencyMs > 1000 ||
          telemetry.db_slow >= 5 ||
          telemetry.db_errors >= 3
        ? "degraded"
        : "ok";

  const redisStatus: ServiceStatus =
    !redisProbe.ok || redisRule?.mode === "down"
      ? "down"
      : redisProbe.latencyMs > 400 || telemetry.redis_errors >= 3
        ? "degraded"
        : "ok";

  const paymentsStatus: ServiceStatus =
    !paymentsProbe.ok || paymentsRule?.mode === "down"
      ? "down"
      : paymentsProbe.latencyMs > 2500 ||
          telemetry.payment_slow >= 3 ||
          telemetry.payment_errors >= 3
        ? "degraded"
        : "ok";

  const overallStatus: ServiceStatus =
    apiStatus === "down" || dbStatus === "down"
      ? "down"
      : apiStatus === "degraded" ||
          dbStatus === "degraded" ||
          redisStatus !== "ok" ||
          paymentsStatus !== "ok"
        ? "degraded"
        : "ok";

  const httpStatus = apiStatus === "down" || dbStatus === "down" ? 503 : 200;

  return NextResponse.json(
    {
      timestamp: new Date().toISOString(),
      overallStatus,
      region: process.env.VERCEL_REGION ?? "local",
      services: {
        api: {
          imsService: "kridha-api-gateway",
          status: apiStatus,
          errors5xx1m: telemetry.api_5xx,
          slow1m: telemetry.api_slow,
          activeChaos: formatActiveChaos(apiRule),
        },
        db: {
          imsService: "kridha-database-service",
          status: dbStatus,
          latencyMs: dbProbe.latencyMs,
          errors1m: telemetry.db_errors,
          slow1m: telemetry.db_slow,
          error: dbProbe.error,
          activeChaos: formatActiveChaos(dbRule),
        },
        redis: {
          imsService: "kridha-redis-service",
          status: redisStatus,
          latencyMs: redisProbe.latencyMs,
          errors1m: telemetry.redis_errors,
          error: redisProbe.error,
          activeChaos: formatActiveChaos(redisRule),
        },
        payments: {
          imsService: "kridha-payment-service",
          status: paymentsStatus,
          latencyMs: paymentsProbe.latencyMs,
          errors1m: telemetry.payment_errors,
          slow1m: telemetry.payment_slow,
          error: paymentsProbe.error,
          activeChaos: formatActiveChaos(paymentsRule),
        },
      },
    },
    { status: httpStatus, headers: NO_STORE },
  );
}
