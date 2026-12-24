/**
 * Route-handler observability wrapper (`withLogger`).
 *
 * What it guarantees for every wrapped API route:
 * 1. Correlates every request with `x-request-id` (reusing incoming or generating UUID)
 *    and sets `kridha.action` on the active OpenTelemetry span.
 * 2. Records Prometheus/OTLP HTTP request counter + latency histogram (`metrics.httpRequest`).
 * 3. Schedules `flushMetricsOtlp()` inside Next.js 16 `after()` so Vercel pushes buffered
 *    delta metrics to Grafana Cloud / OTel Collector after response bytes flush — zero latency impact.
 */

import { NextRequest, NextResponse, after } from "next/server";
import { randomUUID } from "crypto";
import { trace } from "@opentelemetry/api";
import { logger } from "./logger";
import { flushMetricsOtlp, metrics } from "./metrics";
import { getChaosRule, sleep } from "./chaos";
import { recordTelemetry } from "./telemetry";

type StaticRouteHandler = (req: NextRequest) => Promise<NextResponse>;
type DynamicRouteHandler<TParams extends Record<string, string>> = (
  req: NextRequest,
  ctx: { params: Promise<TParams> },
) => Promise<NextResponse>;

/**
 * Safely schedules an OTLP metrics flush via Next.js `after()` (falls back cleanly outside Next runtime).
 */
function scheduleAfterWork(extraWork?: () => Promise<void>): void {
  try {
    after(async () => {
      if (extraWork) await extraWork();
      await flushMetricsOtlp();
    });
  } catch {
    // Running inside unit test or non-Next runtime — skip `after()` scheduling
  }
}

export function withLogger(
  handler: StaticRouteHandler,
  action: string,
): StaticRouteHandler;
export function withLogger<TParams extends Record<string, string>>(
  handler: DynamicRouteHandler<TParams>,
  action: string,
): DynamicRouteHandler<TParams>;
export function withLogger(
  handler: (req: NextRequest, ctx: never) => Promise<NextResponse>,
  action: string,
) {
  return async (req: NextRequest, ctx: never): Promise<NextResponse> => {
    const start = Date.now();
    const requestId = req.headers.get("x-request-id") ?? randomUUID();
    const log = logger.child({ requestId, action });
    const isInternalRoute = req.nextUrl.pathname.startsWith("/api/internal/");

    const span = trace.getActiveSpan();
    if (span) {
      span.setAttribute("kridha.action", action);
      span.setAttribute("kridha.request_id", requestId);
    }

    try {
      if (!isInternalRoute) {
        const apiChaos = await getChaosRule("api");
        if (apiChaos && apiChaos.scope === "all") {
          if (apiChaos.mode === "down") {
            const ms = Date.now() - start;
            metrics.httpError("SERVICE_UNAVAILABLE", 503);
            metrics.httpRequest(req.method, req.nextUrl.pathname, 503, ms);
            scheduleAfterWork(async () => {
              await recordTelemetry("api_5xx");
            });
            log.warn(
              {
                method: req.method,
                path: req.nextUrl.pathname,
                status: 503,
                ms,
                event: "chaos.api_down",
              },
              "API chaos down injected",
            );
            const chaosRes = NextResponse.json(
              {
                success: false,
                code: "SERVICE_UNAVAILABLE",
                message: "Service temporarily unavailable.",
              },
              { status: 503 },
            );
            chaosRes.headers.set("x-request-id", requestId);
            return chaosRes;
          }
          if (apiChaos.mode === "latency" && apiChaos.delayMs) {
            await sleep(apiChaos.delayMs);
          }
        }
      }

      const res = await handler(req, ctx);
      const ms = Date.now() - start;

      metrics.httpRequest(req.method, req.nextUrl.pathname, res.status, ms);
      scheduleAfterWork(
        !isInternalRoute && ms > 2000
          ? async () => {
              await recordTelemetry("api_slow");
            }
          : undefined,
      );

      log.info(
        {
          method: req.method,
          path: req.nextUrl.pathname,
          status: res.status,
          ms,
        },
        "request",
      );

      res.headers.set("x-request-id", requestId);
      return res;
    } catch (err) {
      const ms = Date.now() - start;
      metrics.httpRequest(req.method, req.nextUrl.pathname, 500, ms);
      scheduleAfterWork(async () => {
        await recordTelemetry("api_5xx");
        if (!isInternalRoute && ms > 2000) {
          await recordTelemetry("api_slow");
        }
      });

      log.error(
        {
          method: req.method,
          path: req.nextUrl.pathname,
          ms,
          err,
        },
        "request_failed",
      );
      throw err;
    }
  };
}
