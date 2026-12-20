/**
 * Prisma Client & PostgreSQL connection pool configured for Supabase + Vercel Serverless.
 *
 * Why this setup:
 * - Production runs on ephemeral Vercel functions backed by Supabase's Transaction Pooler
 *   (port 6543, `DATABASE_URL`). Each warm lambda caps its local pg.Pool to `max: 3` so
 *   horizontal concurrency bursts cannot exhaust Supabase free-tier connection slots.
 * - Local development / scripts connect directly (`DIRECT_URL ?? DATABASE_URL`) with a
 *   larger pool and reuse the singleton across Next.js HMR reloads via `globalThis`.
 * - Both `pgPool` and `prisma` are cached on `globalThis` in ALL environments so warm
 *   serverless invocations reuse sockets instead of leaking pools per module evaluation.
 */

import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: pg.Pool;
};

const isProd = process.env.NODE_ENV === "production";
const connectionString = isProd
  ? process.env.DATABASE_URL!
  : (process.env.DIRECT_URL ?? process.env.DATABASE_URL!);

const isLocalHost =
  !connectionString ||
  connectionString.includes("localhost") ||
  connectionString.includes("127.0.0.1");

/**
 * Supabase pooler requires TLS in production.
 * Set `DB_SSL_REJECT_UNAUTHORIZED=false` ONLY if your runtime lacks the Supabase root CA
 * (defaults to `true` in production for full certificate verification).
 */
const sslConfig: pg.PoolConfig["ssl"] = isLocalHost
  ? false
  : {
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
    };

export const pgPool =
  globalForPrisma.pgPool ??
  new pg.Pool({
    connectionString,
    // Keep per-lambda footprint tiny on Vercel + Supabase Free Tier
    max: isProd ? 3 : 15,
    // Release idle sockets quickly before lambda freeze / Supabase idle reaping
    idleTimeoutMillis: isProd ? 10_000 : 30_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: isProd,
    ssl: sslConfig,
  });

globalForPrisma.pgPool = pgPool;

const adapter = new PrismaPg(pgPool);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: isProd ? ["error"] : ["warn", "error"],
  });

globalForPrisma.prisma = prisma;

/**
 * Retries transient database connection blips (e.g., cold-start socket wakeup or pooler failover)
 * with linear backoff. Never retries business/constraint errors.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  delayMs = 500,
): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const isTransient =
        err instanceof Error &&
        (err.message.includes("Can't reach database") ||
          err.message.includes("Connection terminated") ||
          err.message.includes("ECONNREFUSED") ||
          err.message.includes("ETIMEDOUT") ||
          err.message.includes("timeout"));

      if (!isTransient || attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs * attempt));
    }
  }
  throw new Error("unreachable");
}
