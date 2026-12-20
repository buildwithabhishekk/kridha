/**
 * Centralized API error-to-HTTP mapper.
 *
 * Observability invariants:
 * - Known 4xx `AppError` and 422 `ZodError` responses are client errors and NEVER
 *   mark the active OpenTelemetry span as failed.
 * - 5xx `AppError` and unexpected runtime exceptions record the error on the active
 *   OTel span (`SpanStatusCode.ERROR`), increment `kridha_errors_total`, and emit a
 *   trace-correlated Pino error log.
 */

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { AppError } from "./errors";
import { logger } from "./logger";
import { metrics } from "./metrics";

/**
 * Annotates the active OpenTelemetry span when a server-side failure (5xx) occurs.
 */
function markSpanError(err: unknown, message: string): void {
  const span = trace.getActiveSpan();
  if (!span) return;
  if (err instanceof Error) {
    span.recordException(err);
  }
  span.setStatus({ code: SpanStatusCode.ERROR, message });
}

export function handleError(err: unknown): NextResponse {
  if (err instanceof AppError) {
    metrics.httpError(err.code, err.statusCode);
    if (err.statusCode >= 500) {
      markSpanError(err, err.code);
      logger.error({ code: err.code, err }, "AppError 5xx — unexpected");
    }
    return NextResponse.json(
      {
        success: false,
        code: err.code,
        message: err.message,
        ...(err.meta !== undefined ? { meta: err.meta } : {}),
      },
      { status: err.statusCode },
    );
  }

  if (err instanceof ZodError) {
    metrics.httpError("VALIDATION_FAILED", 422);
    return NextResponse.json(
      {
        success: false,
        code: "VALIDATION_FAILED",
        message: "Validation failed. Please check your input.",
        meta: err.issues,
      },
      { status: 422 },
    );
  }

  metrics.httpError("INTERNAL_ERROR", 500);
  markSpanError(err, "INTERNAL_ERROR");
  logger.error({ err }, "Unhandled error in route handler");

  return NextResponse.json(
    {
      success: false,
      code: "INTERNAL_ERROR",
      message: "Something went wrong. Please try again.",
    },
    { status: 500 },
  );
}
