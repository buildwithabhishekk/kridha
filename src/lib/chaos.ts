/**
 * TTL-based fault-injection store and injector backed by raw Redis keys.
 *
 * Guardrails:
 * - Master kill switch: `CHAOS_ENABLED === "true"`. When unset/false, `getChaosRule`
 *   returns `null` immediately with zero Redis reads.
 * - Uses raw, un-chaosed Redis helpers (`rawRedis*`) so injecting `redis: down`
 *   still allows reading/clearing the rule without recursion.
 * - Hard Vercel Hobby caps: `ttlSeconds` in `[10, 600]`, `delayMs` in `[100, 4500]`.
 */

import { z } from "zod";
import {
  rawRedisDel,
  rawRedisGet,
  rawRedisMGet,
  rawRedisSetEx,
} from "./redis";
import { recordTelemetry, type TelemetryMetric } from "./telemetry";

export type ChaosService = "db" | "redis" | "payments" | "api";
export type ChaosMode = "down" | "latency" | "error_spike";
export type ChaosScope = "all" | "health_only";

export const CHAOS_SERVICES: readonly ChaosService[] = [
  "db",
  "redis",
  "payments",
  "api",
] as const;

export interface ChaosRule {
  service: ChaosService;
  mode: ChaosMode;
  delayMs?: number;
  errorCount?: number;
  scope: ChaosScope;
  createdAt: string;
  expiresAt: string;
}

export const ChaosServiceSchema = z.enum(["db", "redis", "payments", "api"]);
export const ChaosModeSchema = z.enum(["down", "latency", "error_spike"]);
export const ChaosScopeSchema = z.enum(["all", "health_only"]);

export const SetChaosRuleSchema = z
  .object({
    service: ChaosServiceSchema,
    mode: ChaosModeSchema,
    ttlSeconds: z.number().int().min(10).max(600),
    delayMs: z.number().int().min(100).max(4500).optional(),
    errorCount: z.number().int().min(1).max(50).optional(),
    scope: ChaosScopeSchema.optional().default("all"),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "latency" && data.delayMs === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["delayMs"],
        message: "delayMs (100..4500) is required when mode is 'latency'",
      });
    }
  });

export type SetChaosRuleInput = z.input<typeof SetChaosRuleSchema>;

const StoredChaosRuleSchema = z.object({
  service: ChaosServiceSchema,
  mode: ChaosModeSchema,
  delayMs: z.number().int().min(100).max(4500).optional(),
  errorCount: z.number().int().min(1).max(50).optional(),
  scope: ChaosScopeSchema,
  createdAt: z.string(),
  expiresAt: z.string(),
});

const ERROR_SPIKE_METRIC_MAP: Record<ChaosService, TelemetryMetric> = {
  db: "db_errors",
  redis: "redis_errors",
  payments: "payment_errors",
  api: "api_5xx",
};

function chaosKey(service: ChaosService): string {
  return `kridha:chaos:${service}`;
}

export function isChaosEnabled(): boolean {
  return process.env.CHAOS_ENABLED === "true";
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createChaosError(
  message: string,
  extras?: Record<string, unknown>,
): Error & { isChaosError: true } {
  const err = new Error(message) as Error & { isChaosError: true };
  err.isChaosError = true;
  if (extras) {
    Object.assign(err, extras);
  }
  return err;
}

export function isChaosError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "isChaosError" in err &&
    (err as { isChaosError?: unknown }).isChaosError === true
  );
}

function parseStoredRule(raw: string | null): ChaosRule | null {
  if (!raw) return null;
  try {
    const parsed = StoredChaosRuleSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    if (Date.parse(parsed.data.expiresAt) <= Date.now()) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * Persists a TTL-bounded chaos rule in raw Redis.
 * For `mode === "error_spike"`, also seeds the corresponding rolling telemetry counter
 * so `/api/internal/health` observes the spike immediately on the next tick.
 */
export async function setChaosRule(
  input: SetChaosRuleInput,
): Promise<ChaosRule> {
  const parsed = SetChaosRuleSchema.parse(input);
  const now = Date.now();
  const errorCount =
    parsed.mode === "error_spike" ? (parsed.errorCount ?? 5) : undefined;

  const rule: ChaosRule = {
    service: parsed.service,
    mode: parsed.mode,
    ...(parsed.mode === "latency" ? { delayMs: parsed.delayMs } : {}),
    ...(errorCount !== undefined ? { errorCount } : {}),
    scope: parsed.scope,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + parsed.ttlSeconds * 1000).toISOString(),
  };

  await rawRedisSetEx(
    chaosKey(parsed.service),
    JSON.stringify(rule),
    parsed.ttlSeconds,
  );

  if (parsed.mode === "error_spike" && errorCount) {
    await recordTelemetry(ERROR_SPIKE_METRIC_MAP[parsed.service], errorCount);
  }

  return rule;
}

/**
 * Clears one chaos rule or all 4 service chaos rules when `service` is omitted.
 */
export async function clearChaosRule(service?: ChaosService): Promise<void> {
  const keys = service
    ? [chaosKey(service)]
    : CHAOS_SERVICES.map((s) => chaosKey(s));
  await rawRedisDel(...keys);
}

/**
 * Fetches a single active chaos rule from raw Redis.
 * Immediately returns `null` (zero Redis reads) when `CHAOS_ENABLED !== "true"`,
 * and fails open on Redis errors.
 */
export async function getChaosRule(
  service: ChaosService,
): Promise<ChaosRule | null> {
  if (!isChaosEnabled()) return null;
  try {
    const raw = await rawRedisGet(chaosKey(service));
    return parseStoredRule(raw);
  } catch {
    return null;
  }
}

/**
 * Fetches all active chaos rules in a single raw Redis MGET.
 * Immediately returns `{}` when `CHAOS_ENABLED !== "true"`.
 */
export async function getAllChaosRules(): Promise<
  Partial<Record<ChaosService, ChaosRule>>
> {
  if (!isChaosEnabled()) return {};
  try {
    const rawValues = await rawRedisMGet(
      CHAOS_SERVICES.map((s) => chaosKey(s)),
    );
    const active: Partial<Record<ChaosService, ChaosRule>> = {};
    for (let i = 0; i < CHAOS_SERVICES.length; i++) {
      const rule = parseStoredRule(rawValues[i] ?? null);
      if (rule) {
        active[CHAOS_SERVICES[i]] = rule;
      }
    }
    return active;
  } catch {
    return {};
  }
}
