/**
 * Centralized API error-to-HTTP mapper.
 *
 * Observability invariants:
 * - Known 4xx `AppError` and 422 `ZodError` responses are client errors and NEVER
 *   mark the active OpenTelemetry span as failed.
 * - Prisma/PostgreSQL infrastructure errors record `kridha_db_errors_total` and map
 *   to `503 SERVICE_UNAVAILABLE` (or `409 CONCURRENCY_CONFLICT` on `P2034`).
 * - 5xx `AppError` and unexpected runtime exceptions record the error on the active
 *   OTel span (`SpanStatusCode.ERROR`), increment `kridha_errors_total`, and emit a
 *   trace-correlated Pino error log.
 */

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { AppError } from "./errors";
import { logger } from "./logger";
import { metrics } from "./metrics";
import { recordTelemetry } from "./telemetry";

function classifyDbError(err: unknown): {
  operation: "query" | "transaction";
  code: "connection" | "timeout" | "lock_conflict" | "pool_exhausted";
  status: 409 | 503;
  appCode: string;
  message: string;
} | null {
  if (err instanceof Prisma.PrismaClientInitializationError) {
    return {
      operation: "query",
      code: "connection",
      status: 503,
      appCode: "SERVICE_UNAVAILABLE",
      message: "Database temporarily unavailable. Please try again.",
    };
  }

  const rawCode =
    err instanceof Prisma.PrismaClientKnownRequestError
      ? err.code
      : typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";

  if (
    [
      "P1001",
      "P1002",
      "P1017",
      "ECONNREFUSED",
      "57P01",
      "08001",
      "08006",
    ].includes(rawCode)
  ) {
    return {
      operation: "query",
      code: "connection",
      status: 503,
      appCode: "SERVICE_UNAVAILABLE",
      message: "Database temporarily unavailable. Please try again.",
    };
  }
  if (["P1008", "ETIMEDOUT", "57014"].includes(rawCode)) {
    return {
      operation: "query",
      code: "timeout",
      status: 503,
      appCode: "SERVICE_UNAVAILABLE",
      message: "Database request timed out. Please try again.",
    };
  }
  if (rawCode === "P2024") {
    return {
      operation: "query",
      code: "pool_exhausted",
      status: 503,
      appCode: "SERVICE_UNAVAILABLE",
      message: "Database is busy. Please retry shortly.",
    };
  }
  if (rawCode === "P2034") {
    return {
      operation: "transaction",
      code: "lock_conflict",
      status: 409,
      appCode: "CONCURRENCY_CONFLICT",
      message: "Concurrent update conflict. Please retry.",
    };
  }
  return null;
}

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
      void recordTelemetry("api_5xx");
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

  const dbErr = classifyDbError(err);
  if (dbErr) {
    metrics.dbError(dbErr.operation, dbErr.code);
    metrics.httpError(dbErr.appCode, dbErr.status);
    void recordTelemetry("db_errors");
    if (dbErr.status >= 500) {
      markSpanError(err, dbErr.appCode);
      void recordTelemetry("api_5xx");
    }
    logger.error(
      { err, dbErrorCode: dbErr.code, event: "db.error" },
      "Database infrastructure error in route handler",
    );
    return NextResponse.json(
      { success: false, code: dbErr.appCode, message: dbErr.message },
      { status: dbErr.status },
    );
  }

  metrics.httpError("INTERNAL_ERROR", 500);
  void recordTelemetry("api_5xx");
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