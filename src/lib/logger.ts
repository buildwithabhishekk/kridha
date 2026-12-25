/**
 * Trace-correlated structured JSON logger (Pino).
 *
 * Observability invariants:
 * - Automatically attaches active OpenTelemetry `traceId` and `spanId` to every log record
 *   via Pino `mixin()` so Vercel/OTLP Collector logs jump directly to distributed traces.
 * - Redacts credentials, PINs, OTPs, cookies, signatures, and bank/KYC fields before stdout.
 * - Uses `pino-pretty` in dev only; emits raw newline-delimited JSON in production.
 */

import pino from "pino";
import { trace } from "@opentelemetry/api";

const isDev = process.env.NODE_ENV !== "production";

export const logger = pino({
  level: isDev ? "debug" : "info",
  ...(isDev && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:HH:MM:ss",
        ignore: "pid,hostname",
      },
    },
  }),
  base: {
    service: "kridha-api",
    env: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
  },
  mixin() {
    const span = trace.getActiveSpan();
    if (!span) return {};
    const ctx = span.spanContext();
    if (!ctx.traceId || !ctx.spanId) return {};
    return {
      traceId: ctx.traceId,
      spanId: ctx.spanId,
    };
  },
  redact: {
    paths: [
      "pinHash",
      "newPin",
      "confirmPin",
      "otp",
      "deliveryOtp",
      "refreshToken",
      "accessToken",
      "tokenHash",
      "authorization",
      "userSession",
      "headers.authorization",
      "headers.cookie",
      "headers['x-razorpay-signature']",
      "body.pin",
      "body.newPin",
      "body.otp",
      "razorpaySignature",
      "accountNumber",
      "ifscCode",
      "panNumber",
      "gstNumber",
    ],
    censor: "[REDACTED]",
  },
});
