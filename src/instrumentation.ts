/**
 * Next.js 16 instrumentation hook (`src/instrumentation.ts`).
 *
 * Responsibilities:
 * 1. `register()` — initializes `@vercel/otel` for automatic HTTP, Route Handler,
 *    and outbound `fetch` OpenTelemetry distributed tracing on Vercel (exports via
 *    `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_HEADERS` or Vercel OTel Drain).
 * 2. `onRequestError()` — captures unhandled Next.js server/RSC/route errors into
 *    trace-correlated Pino JSON logs + Prometheus/OTLP error metrics and flushes
 *    before the serverless invocation terminates.
 */

import type { Instrumentation } from "next";
import { registerOTel } from "@vercel/otel";

export function register() {
  registerOTel({
    serviceName: process.env.OTEL_SERVICE_NAME ?? "kridha-api",
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  const [{ logger }, { metrics, flushMetricsOtlp }, { recordTelemetry }] = await Promise.all([
    import("@/lib/logger"),
    import("@/lib/metrics"),
    import("@/lib/telemetry"),
  ]);

  const message = err instanceof Error ? err.message : String(err);
  const digest =
    typeof err === "object" && err !== null && "digest" in err
      ? String((err as { digest?: unknown }).digest)
      : undefined;

  metrics.httpError("UNHANDLED_SERVER_ERROR", 500);
  try {
    await recordTelemetry("api_5xx");
  } catch {
    // Fail-open
  }

  logger.error(
    {
      event: "server.request_error",
      message,
      digest,
      method: request.method,
      path: request.path,
      routePath: context.routePath,
      routeType: context.routeType,
    },
    "Unhandled Next.js server error",
  );

  await flushMetricsOtlp();
};
