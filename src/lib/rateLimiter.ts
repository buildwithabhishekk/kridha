/**
 * Dual-mode sliding-window rate limiter (Upstash HTTP in production, lazy local Redis in dev).
 *
 * Serverless invariant:
 * - Never executes top-level `await` at module import time so cold starts and `next build`
 *   never block or crash when a local Redis socket is unreachable.
 * - Fails open on transient Redis errors to preserve API availability.
 */

import { Ratelimit } from "@upstash/ratelimit";
import { Redis as UpstashRedis } from "@upstash/redis";
import { createClient } from "redis";
import { logger } from "./logger";

// Normalized rate-limit check outcome returned by both Upstash and local Redis limiters.
export interface RateLimitResult {
  success: boolean;
  remaining: number;
}

// Uniform rate-limiter handle consumed by `src/proxy.ts`.
export interface RateLimiterHandle {
  limit: (key: string) => Promise<RateLimitResult>;
}

// Complete set of Kridha rate-limiting tiers.
export interface KridhaLimiters {
  generalLimiter: RateLimiterHandle;
  authLimiter: RateLimiterHandle;
  adminAuthLimiter: RateLimiterHandle;
  accountLimiter: RateLimiterHandle;
  globalAuthLimiter: RateLimiterHandle;
  refreshLimiter: RateLimiterHandle;
}

const hasUpstash = Boolean(process.env.UPSTASH_REDIS_REST_URL?.length);

/**
 * Creates Upstash HTTP-backed sliding-window limiters for Vercel serverless production.
 */
function makeUpstashLimiters(): KridhaLimiters {
  const redis = new UpstashRedis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  });

  return {
    generalLimiter: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, "1 m"),
    }),
    authLimiter: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, "1 m"),
    }),
    adminAuthLimiter: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(3, "1 m"),
    }),
    accountLimiter: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, "15 m"),
    }),
    globalAuthLimiter: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(3000, "1 m"),
    }),
    refreshLimiter: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, "1 m"),
    }),
  };
}

type LocalRedisClient = ReturnType<typeof createClient>;

let localClientPromise: Promise<LocalRedisClient | null> | null = null;

/**
 * Lazily opens a single local Docker Redis connection on first rate-limit check in dev.
 * Returns `null` if local Redis is down so callers cleanly fail open.
 */
async function getLocalRedisClient(): Promise<LocalRedisClient | null> {
  if (!localClientPromise) {
    localClientPromise = (async () => {
      try {
        const client = createClient({
          url: process.env.REDIS_URL ?? "redis://localhost:6379",
          socket: {
            connectTimeout: 1_000,
            reconnectStrategy: false,
          },
        });
        client.on("error", () => {
          // Handled via fail-open below; prevent unhandled EventEmitter crash
        });
        await client.connect();
        return client;
      } catch {
        logger.warn(
          {},
          "Local Redis unavailable — dev rate limiting disabled (fail-open)",
        );
        return null;
      }
    })();
  }
  return localClientPromise;
}

/**
 * Local sorted-set sliding window limiter used only in local dev when Upstash is unconfigured.
 */
class LocalRateLimit implements RateLimiterHandle {
  private readonly maxRequests: number;
  private readonly windowSeconds: number;

  constructor(maxRequests: number, windowSeconds: number) {
    this.maxRequests = maxRequests;
    this.windowSeconds = windowSeconds;
  }

  /**
   * Evaluates and records one request timestamp in Redis ZSET; fails open if Redis is offline.
   */
  async limit(key: string): Promise<RateLimitResult> {
    const client = await getLocalRedisClient();
    if (!client || !client.isReady) {
      return { success: true, remaining: this.maxRequests };
    }

    try {
      const now = Date.now();
      const windowMs = this.windowSeconds * 1000;
      const redisKey = `rl:${key}`;

      await client.zRemRangeByScore(redisKey, 0, now - windowMs);
      const count = await client.zCard(redisKey);

      if (count >= this.maxRequests) {
        return { success: false, remaining: 0 };
      }

      await client.zAdd(redisKey, {
        score: now,
        value: crypto.randomUUID(),
      });
      await client.expire(redisKey, this.windowSeconds);

      return { success: true, remaining: this.maxRequests - count - 1 };
    } catch {
      return { success: true, remaining: this.maxRequests };
    }
  }
}

/**
 * Instantiates lazy local-Redis limiters synchronously without blocking module load.
 */
function makeLocalLimiters(): KridhaLimiters {
  return {
    generalLimiter: new LocalRateLimit(60, 60),
    authLimiter: new LocalRateLimit(5, 60),
    adminAuthLimiter: new LocalRateLimit(3, 60),
    accountLimiter: new LocalRateLimit(10, 900),
    globalAuthLimiter: new LocalRateLimit(3000, 60),
    refreshLimiter: new LocalRateLimit(30, 60),
  };
}

export const limiters: KridhaLimiters = hasUpstash
  ? makeUpstashLimiters()
  : makeLocalLimiters();
