import { NextRequest } from "next/server";
import { verifyBearerToken } from "@/lib/internalAuth";
import {
  clearChaosRule,
  getAllChaosRules,
  getChaosRule,
  isChaosEnabled,
  isChaosError,
  setChaosRule,
} from "@/lib/chaos";
import { getTelemetrySnapshot, recordTelemetry } from "@/lib/telemetry";
import * as redisLib from "@/lib/redis";
import { withRetry } from "@/lib/db";
import { handleError } from "@/lib/handleError";

jest.mock("@/lib/redis", () => {
  const store = new Map<string, string>();
  const actual = jest.requireActual("@/lib/redis");
  return {
    ...actual,
    rawRedisGet: jest.fn(async (k: string) => store.get(k) ?? null),
    rawRedisSetEx: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    rawRedisDel: jest.fn(async (...keys: string[]) => {
      for (const k of keys) store.delete(k);
    }),
    rawRedisIncrByEx: jest.fn(async (k: string, amount: number) => {
      const next = Number(store.get(k) ?? "0") + amount;
      store.set(k, String(next));
      return next;
    }),
    rawRedisMGet: jest.fn(async (keys: string[]) =>
      keys.map((k) => store.get(k) ?? null),
    ),
    __clearMockStore: () => store.clear(),
  };
});

describe("Phase 18 IMS internal auth, chaos store, and rolling telemetry", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    (redisLib as unknown as { __clearMockStore: () => void }).__clearMockStore();
    jest.clearAllMocks();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test("verifyBearerToken enforces constant-time exact Bearer match without throwing", () => {
    const validReq = new NextRequest("http://localhost/api/internal/health", {
      headers: { authorization: "Bearer super-secret-32-character-token-1234" },
    });
    const wrongReq = new NextRequest("http://localhost/api/internal/health", {
      headers: { authorization: "Bearer short" },
    });
    const missingReq = new NextRequest("http://localhost/api/internal/health");

    expect(
      verifyBearerToken(validReq, "super-secret-32-character-token-1234"),
    ).toBe(true);
    expect(
      verifyBearerToken(wrongReq, "super-secret-32-character-token-1234"),
    ).toBe(false);
    expect(
      verifyBearerToken(missingReq, "super-secret-32-character-token-1234"),
    ).toBe(false);
    expect(verifyBearerToken(validReq, undefined)).toBe(false);
    expect(verifyBearerToken(validReq, "")).toBe(false);
  });

  test("getChaosRule short-circuits with zero Redis reads when CHAOS_ENABLED is not true", async () => {
    delete process.env.CHAOS_ENABLED;
    expect(isChaosEnabled()).toBe(false);

    const rule = await getChaosRule("db");
    expect(rule).toBeNull();
    expect(redisLib.rawRedisGet).not.toHaveBeenCalled();

    const all = await getAllChaosRules();
    expect(all).toEqual({});
    expect(redisLib.rawRedisMGet).not.toHaveBeenCalled();
  });

  test("setChaosRule enforces TTL/delay bounds, seeds telemetry on error_spike, and clears cleanly", async () => {
    process.env.CHAOS_ENABLED = "true";

    await expect(
      setChaosRule({ service: "db", mode: "down", ttlSeconds: 999 }),
    ).rejects.toThrow();

    await expect(
      setChaosRule({ service: "payments", mode: "latency", ttlSeconds: 60 }),
    ).rejects.toThrow();

    await expect(
      setChaosRule({
        service: "payments",
        mode: "latency",
        delayMs: 9000,
        ttlSeconds: 60,
      }),
    ).rejects.toThrow();

    const spikeRule = await setChaosRule({
      service: "payments",
      mode: "error_spike",
      errorCount: 8,
      ttlSeconds: 180,
    });
    expect(spikeRule.service).toBe("payments");
    expect(spikeRule.errorCount).toBe(8);

    const fetched = await getChaosRule("payments");
    expect(fetched?.mode).toBe("error_spike");

    const snap = await getTelemetrySnapshot();
    expect(snap.payment_errors).toBe(8);

    await clearChaosRule("payments");
    expect(await getChaosRule("payments")).toBeNull();
  });

  test("rolling telemetry records increments and sums current+previous minute buckets", async () => {
    await recordTelemetry("db_errors", 2);
    await recordTelemetry("api_5xx", 3);

    const snap = await getTelemetrySnapshot();
    expect(snap.db_errors).toBe(2);
    expect(snap.api_5xx).toBe(3);
    expect(snap.redis_errors).toBe(0);
  });

  test("withRetry fails fast on chaos DB errors and handleError maps P1001 to 503", async () => {
    let attempts = 0;
    const chaosErr = Object.assign(
      new Error("CHAOS_DB_DOWN: Can't reach database server"),
      { code: "P1001", isChaosError: true },
    );
    expect(isChaosError(chaosErr)).toBe(true);

    await expect(
      withRetry(async () => {
        attempts++;
        throw chaosErr;
      }, 3, 50),
    ).rejects.toThrow("CHAOS_DB_DOWN");

    expect(attempts).toBe(1);

    const res = handleError(chaosErr);
    expect(res.status).toBe(503);
  });
});
