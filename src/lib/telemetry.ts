/**
 * Cross-lambda rolling 1–2 minute telemetry counters backed by raw Redis keys.
 *
 * Why this exists alongside OpenTelemetry/Prometheus:
 * - Vercel serverless lambdas scale horizontally across isolated processes, so
 *   in-memory counters drift per instance.
 * - Storing 60-second epoch buckets (`kridha:tel:<metric>:<minuteEpoch>`, EX 120s)
 *   gives `/api/internal/health` a consistent cross-lambda rolling error/slowness
 *   snapshot with zero Prisma migrations.
 * - Uses raw, un-chaosed Redis helpers so telemetry never recurses into chaos rules
 *   and always fails open on Redis outages.
 */

import { rawRedisIncrByEx, rawRedisMGet } from "./redis";

export type TelemetryMetric =
  | "db_errors"
  | "db_slow"
  | "redis_errors"
  | "payment_errors"
  | "payment_slow"
  | "api_5xx"
  | "api_slow";

export const TELEMETRY_METRICS: readonly TelemetryMetric[] = [
  "db_errors",
  "db_slow",
  "redis_errors",
  "payment_errors",
  "payment_slow",
  "api_5xx",
  "api_slow",
] as const;

const BUCKET_TTL_SECONDS = 120;

function currentMinuteEpoch(nowMs = Date.now()): number {
  return Math.floor(nowMs / 60_000);
}

function bucketKey(metric: TelemetryMetric, minuteEpoch: number): string {
  return `kridha:tel:${metric}:${minuteEpoch}`;
}

export function emptyTelemetrySnapshot(): Record<TelemetryMetric, number> {
  return {
    db_errors: 0,
    db_slow: 0,
    redis_errors: 0,
    payment_errors: 0,
    payment_slow: 0,
    api_5xx: 0,
    api_slow: 0,
  };
}

/**
 * Increments a rolling 1-minute telemetry bucket in raw Redis (fail-open).
 */
export async function recordTelemetry(
  metric: TelemetryMetric,
  amount = 1,
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) return;
  try {
    const key = bucketKey(metric, currentMinuteEpoch());
    await rawRedisIncrByEx(key, Math.round(amount), BUCKET_TTL_SECONDS);
  } catch {
    // Fail-open: telemetry must never slow or break requests
  }
}

/**
 * Reads current + previous minute buckets for all 7 metrics in a single MGET
 * and returns summed 1–2m rolling counts (zeroes on Redis failure).
 */
export async function getTelemetrySnapshot(): Promise<
  Record<TelemetryMetric, number>
> {
  const snapshot = emptyTelemetrySnapshot();
  try {
    const nowEpoch = currentMinuteEpoch();
    const prevEpoch = nowEpoch - 1;
    const keys: string[] = [];

    for (const metric of TELEMETRY_METRICS) {
      keys.push(bucketKey(metric, nowEpoch));
      keys.push(bucketKey(metric, prevEpoch));
    }

    const values = await rawRedisMGet(keys);

    for (let i = 0; i < TELEMETRY_METRICS.length; i++) {
      const metric = TELEMETRY_METRICS[i];
      const cur = Number(values[i * 2] ?? 0);
      const prev = Number(values[i * 2 + 1] ?? 0);
      snapshot[metric] =
        (Number.isFinite(cur) ? cur : 0) + (Number.isFinite(prev) ? prev : 0);
    }

    return snapshot;
  } catch {
    return snapshot;
  }
}
