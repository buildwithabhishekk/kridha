/**
 * Serverless-native Prometheus-compatible metrics registry + OTLP/HTTP JSON pusher.
 *
 * Why this architecture on Vercel Serverless:
 * - Standard Prometheus pull-scraping fails on Vercel because functions are ephemeral,
 *   scale to zero, and spin up across isolated concurrent instances.
 * - Here, every route invocation records low-cardinality Counters & Histograms and
 *   flushes delta batches via standard OTLP/HTTP JSON (`POST ${OTEL_EXPORTER_OTLP_ENDPOINT}/v1/metrics`)
 *   inside Next.js `after()` — guaranteeing delivery before lambda freeze with zero added p95 latency.
 * - OTLP Collector Cloud OTLP natively ingests these OTLP metrics into Prometheus/Mimir for PromQL
 *   dashboards & alerting, while `formatPrometheusText()` also powers `GET /api/metrics` for
 *   local Docker Prometheus + Alertmanager testing.
 */

import { logger } from "@/lib/logger";

// Supported low-cardinality metric label map.
export type MetricLabels = Record<string, string>;

// Standard HTTP latency buckets in milliseconds (Prometheus & OTLP explicit bounds).
const HTTP_DURATION_BUCKETS_MS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

// Payment gateway latency buckets in milliseconds.
const PAYMENT_DURATION_BUCKETS_MS = [50, 100, 250, 500, 1000, 2500, 5000, 10000];

interface CounterDef {
  name: string;
  help: string;
  cumulative: Map<string, { labels: MetricLabels; value: number }>;
  delta: Map<string, { labels: MetricLabels; value: number }>;
}

interface HistogramObservation {
  labels: MetricLabels;
  bucketCounts: number[]; // length === bounds.length + 1 (last bucket is +Inf)
  sum: number;
  count: number;
}

interface HistogramDef {
  name: string;
  help: string;
  unit: string;
  bounds: number[];
  cumulative: Map<string, HistogramObservation>;
  delta: Map<string, HistogramObservation>;
}

interface GaugeDef {
  name: string;
  help: string;
  current: Map<string, { labels: MetricLabels; value: number }>;
  pending: Map<string, { labels: MetricLabels; value: number }>;
}

const getServiceName = () => process.env.OTEL_SERVICE_NAME ?? "kridha-api";
const getDeployEnv = () =>
  process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development";
const INSTANCE_ID = `${process.env.VERCEL_REGION ?? "local"}-${globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10)
  }`;

const counters = new Map<string, CounterDef>();
const histograms = new Map<string, HistogramDef>();
const gauges = new Map<string, GaugeDef>();
// Fixed per-process start timestamp for OTLP CUMULATIVE temporality (required by OTLP Collector Cloud Mimir)
let processStartTimeNs = BigInt(Date.now()) * BigInt(1_000_000);
let lastFlushTimeNs = processStartTimeNs;

/**
 * Serializes a label map into a deterministic lookup key.
 */
function labelKey(labels: MetricLabels): string {
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([k, v]) => `${k}=${v}`).join("|");
}

/**
 * Normalizes dynamic API path segments (CUIDs, UUIDs, numeric IDs) into `:id`
 * so Prometheus/Mimir never suffers high-cardinality label explosion.
 */
export function normalizeRoutePath(pathname: string): string {
  return pathname
    .split("/")
    .map((seg, idx) => {
      if (idx === 0 || !seg) return seg;
      // UUIDs
      if (
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          seg,
        )
      ) {
        return ":id";
      }
      // CUIDs (c... 20+ chars) or seed IDs or pure numeric IDs
      if (
        /^c[a-z0-9]{20,}$/i.test(seg) ||
        /^seed-[a-z0-9-]+$/i.test(seg) ||
        /^\d+$/.test(seg) ||
        seg.length > 24
      ) {
        return ":id";
      }
      return seg;
    })
    .join("/");
}

/**
 * Registers or retrieves a named Counter definition.
 */
function getCounter(name: string, help: string): CounterDef {
  let def = counters.get(name);
  if (!def) {
    def = { name, help, cumulative: new Map(), delta: new Map() };
    counters.set(name, def);
  }
  return def;
}

/**
 * Registers or retrieves a named Histogram definition.
 */
function getHistogram(
  name: string,
  help: string,
  unit: string,
  bounds: number[],
): HistogramDef {
  let def = histograms.get(name);
  if (!def) {
    def = { name, help, unit, bounds, cumulative: new Map(), delta: new Map() };
    histograms.set(name, def);
  }
  return def;
}

/**
 * Increments a Counter in both cumulative (for `/api/metrics`) and delta (for OTLP push) stores.
 */
function incCounter(
  name: string,
  help: string,
  labels: MetricLabels,
  amount = 1,
): void {
  const def = getCounter(name, help);
  const key = labelKey(labels);

  const cum = def.cumulative.get(key);
  if (cum) {
    cum.value += amount;
  } else {
    def.cumulative.set(key, { labels: { ...labels }, value: amount });
  }

  const del = def.delta.get(key);
  if (del) {
    del.value += amount;
  } else {
    def.delta.set(key, { labels: { ...labels }, value: amount });
  }
}

/**
 * Records a numeric observation into a Histogram's explicit buckets.
 */
function observeHistogram(
  name: string,
  help: string,
  unit: string,
  bounds: number[],
  labels: MetricLabels,
  value: number,
): void {
  const def = getHistogram(name, help, unit, bounds);
  const key = labelKey(labels);

  // Determine exact single bucket index for OTLP (non-cumulative bucketCounts)
  let bucketIdx = bounds.length;
  for (let i = 0; i < bounds.length; i++) {
    if (value <= bounds[i]) {
      bucketIdx = i;
      break;
    }
  }

  const updateMap = (map: Map<string, HistogramObservation>) => {
    let obs = map.get(key);
    if (!obs) {
      obs = {
        labels: { ...labels },
        bucketCounts: new Array(bounds.length + 1).fill(0),
        sum: 0,
        count: 0,
      };
      map.set(key, obs);
    }
    obs.bucketCounts[bucketIdx] += 1;
    obs.sum += value;
    obs.count += 1;
  };

  updateMap(def.cumulative);
  updateMap(def.delta);
}

function setGauge(
  name: string,
  help: string,
  labels: MetricLabels,
  value: number,
): void {
  let def = gauges.get(name);
  if (!def) {
    def = { name, help, current: new Map(), pending: new Map() };
    gauges.set(name, def);
  }
  const key = labelKey(labels);
  const entry = { labels: { ...labels }, value };
  def.current.set(key, entry);
  def.pending.set(key, entry);
}

// ── Domain & HTTP Instrumentation API ─────────────────────────────────────────

export const metrics = {
  /** Records HTTP request count + latency histogram with low-cardinality labels. */
  httpRequest(
    method: string,
    pathname: string,
    status: number,
    durationMs: number,
  ): void {
    const route = normalizeRoutePath(pathname);
    const statusClass = `${Math.floor(status / 100)}xx`;
    const labels = {
      method: method.toUpperCase(),
      route,
      status_class: statusClass,
    };

    incCounter(
      "kridha_http_requests_total",
      "Total HTTP API requests handled by Kridha",
      labels,
    );
    observeHistogram(
      "kridha_http_request_duration_ms",
      "HTTP API request latency distribution in milliseconds",
      "ms",
      HTTP_DURATION_BUCKETS_MS,
      { method: method.toUpperCase(), route },
      Math.max(0, durationMs),
    );
  },

  /** Records application error counts by machine-readable code & HTTP status class. */
  httpError(code: string, statusCode: number): void {
    incCounter("kridha_errors_total", "Total application errors emitted", {
      code,
      status_class: `${Math.floor(statusCode / 100)}xx`,
    });
  },

  /** Records authentication outcomes (`login_success`, `login_failed`, `pin_locked`, `token_theft`, etc.). */
  authEvent(event: string): void {
    incCounter("kridha_auth_events_total", "Authentication and session events", {
      event,
    });
  },

  /** Records rate-limit rejections by enforcement layer (`ip`, `account`, `global`, `admin`). */
  rateLimitHit(layer: "ip" | "account" | "global" | "admin"): void {
    incCounter("kridha_rate_limit_hits_total", "Total rate-limit 429 rejections", {
      layer,
    });
  },

  /** Records order lifecycle events (`created`, `cancelled`, `completed`, `stock_conflict`). */
  orderEvent(event: string): void {
    incCounter("kridha_orders_events_total", "Order lifecycle events", {
      event,
    });
  },

  /** Records payment & webhook reconciliation events (`verify_ok`, `verify_fail`, `webhook_captured`, `webhook_duplicate`, etc.). */
  paymentEvent(event: string): void {
    incCounter(
      "kridha_payments_events_total",
      "Payment verification and webhook events",
      { event },
    );
  },

  /** Records bounded-label payment gateway / webhook / verification errors. */
  paymentError(
    operation:
      | "create_order"
      | "verify_checkout"
      | "webhook"
      | "create_link"
      | "rollback",
    reason:
      | "razorpay_api"
      | "invalid_signature"
      | "amount_mismatch"
      | "rollback_failed"
      | "dispute"
      | "payment_failed"
      | "refund_failed"
      | "handler_failed",
  ): void {
    incCounter(
      "kridha_payment_errors_total",
      "Total Razorpay payment, verification, webhook, and rollback errors",
      { operation, reason },
    );
  },

  /** Records outbound Razorpay API latency distribution in milliseconds. */
  paymentDuration(
    operation: "create_order" | "verify_checkout" | "create_link",
    durationMs: number,
  ): void {
    observeHistogram(
      "kridha_payment_duration_ms",
      "Outbound Razorpay API call latency in milliseconds",
      "ms",
      PAYMENT_DURATION_BUCKETS_MS,
      { operation },
      Math.max(0, durationMs),
    );
  },

  /** Records bounded-label PostgreSQL / Prisma infrastructure errors. */
  dbError(
    operation: "query" | "transaction" | "health",
    code:
      | "connection"
      | "timeout"
      | "lock_conflict"
      | "pool_exhausted"
      | "rollback_failed"
      | "unknown",
  ): void {
    incCounter(
      "kridha_db_errors_total",
      "Total PostgreSQL and Prisma database errors",
      { operation, code },
    );
  },

  /** Records fail-open Redis cache and rate-limiter errors. */
  redisError(
    operation:
      | "cache_get"
      | "cache_set"
      | "cache_del"
      | "cache_lock"
      | "ratelimit"
      | "health",
  ): void {
    incCounter(
      "kridha_redis_errors_total",
      "Total Redis cache, lock, rate-limit, and health probe errors",
      { operation },
    );
  },

  /** Records live dependency availability gauge (1 = up, 0 = down). */
  dependencyUp(dependency: "postgres" | "redis", up: boolean): void {
    setGauge(
      "kridha_health_dependency_up",
      "Dependency health probe status (1=up, 0=down)",
      { dependency },
      up ? 1 : 0,
    );
  },

  /** Clears all in-memory metrics (used in unit tests). */
  reset(): void {
    counters.clear();
    histograms.clear();
    gauges.clear();
    processStartTimeNs = BigInt(Date.now()) * BigInt(1_000_000);
    lastFlushTimeNs = processStartTimeNs;
  },
};

// ── Prometheus Text Exposition Format (`GET /api/metrics`) ────────────────────

function escapePromLabel(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n");
}

function formatPromLabels(labels: MetricLabels): string {
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return "";
  return (
    "{" +
    entries.map(([k, v]) => `${k}="${escapePromLabel(v)}"`).join(",") +
    "}"
  );
}

/**
 * Renders all registered Counters & Histograms in Prometheus 0.0.4 text exposition format.
 */
export function formatPrometheusText(): string {
  const lines: string[] = [];

  for (const def of counters.values()) {
    lines.push(`# HELP ${def.name} ${def.help}`);
    lines.push(`# TYPE ${def.name} counter`);
    for (const item of def.cumulative.values()) {
      lines.push(`${def.name}${formatPromLabels(item.labels)} ${item.value}`);
    }
  }

  for (const def of histograms.values()) {
    lines.push(`# HELP ${def.name} ${def.help}`);
    lines.push(`# TYPE ${def.name} histogram`);
    for (const obs of def.cumulative.values()) {
      let running = 0;
      for (let i = 0; i < def.bounds.length; i++) {
        running += obs.bucketCounts[i];
        lines.push(
          `${def.name}_bucket${formatPromLabels({
            ...obs.labels,
            le: String(def.bounds[i]),
          })} ${running}`,
        );
      }
      running += obs.bucketCounts[def.bounds.length];
      lines.push(
        `${def.name}_bucket${formatPromLabels({
          ...obs.labels,
          le: "+Inf",
        })} ${running}`,
      );
      lines.push(`${def.name}_sum${formatPromLabels(obs.labels)} ${obs.sum}`);
      lines.push(
        `${def.name}_count${formatPromLabels(obs.labels)} ${obs.count}`,
      );
    }
  }

  for (const def of gauges.values()) {
    lines.push(`# HELP ${def.name} ${def.help}`);
    lines.push(`# TYPE ${def.name} gauge`);
    for (const item of def.current.values()) {
      lines.push(`${def.name}${formatPromLabels(item.labels)} ${item.value}`);
    }
  }

  return lines.join("\n") + (lines.length ? "\n" : "");
}

// ── OTLP/HTTP JSON Metric Push (Vercel Serverless -> OTLP Collector Cloud / Collector)

function toOtlpAttributes(labels: MetricLabels) {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({
      key,
      value: { stringValue: value },
    }));
}

/**
 * Builds a spec-compliant OTLP/HTTP JSON `ExportMetricsServiceRequest` from buffered
 * delta observations and drains the delta buffer atomically.
 * Returns `null` when no new observations exist since the previous flush.
 */
export function drainOtlpMetricsPayload(): Record<string, unknown> | null {
  const rawNowNs = BigInt(Date.now()) * BigInt(1_000_000);
  const nowNs =
    rawNowNs > lastFlushTimeNs
      ? rawNowNs
      : lastFlushTimeNs + BigInt(1_000_000);
  const startTimeUnixNano = processStartTimeNs.toString();
  const timeUnixNano = nowNs.toString();

  const otlpMetrics: Array<Record<string, unknown>> = [];

  for (const def of counters.values()) {
    if (def.delta.size === 0) continue;
    const dataPoints = [...def.delta.keys()]
      .map((key) => def.cumulative.get(key))
      .filter((entry): entry is { labels: MetricLabels; value: number } => Boolean(entry))
      .map((entry) => ({
        attributes: toOtlpAttributes(entry.labels),
        startTimeUnixNano,
        timeUnixNano,
        asInt: String(Math.round(entry.value)),
      }));
    def.delta.clear();

    otlpMetrics.push({
      name: def.name,
      description: def.help,
      unit: "",
      sum: {
        dataPoints,
        aggregationTemporality: 2, // AGGREGATION_TEMPORALITY_CUMULATIVE (OTLP Collector Cloud Mimir requirement)
        isMonotonic: true,
      },
    });
  }

  for (const def of histograms.values()) {
    if (def.delta.size === 0) continue;
    const dataPoints = [...def.delta.keys()]
      .map((key) => def.cumulative.get(key))
      .filter((obs): obs is HistogramObservation => Boolean(obs))
      .map((obs) => ({
        attributes: toOtlpAttributes(obs.labels),
        startTimeUnixNano,
        timeUnixNano,
        count: String(obs.count),
        sum: obs.sum,
        explicitBounds: def.bounds,
        bucketCounts: obs.bucketCounts.map((c) => String(c)),
      }));
    def.delta.clear();

    otlpMetrics.push({
      name: def.name,
      description: def.help,
      unit: "",
      histogram: {
        dataPoints,
        aggregationTemporality: 2, // AGGREGATION_TEMPORALITY_CUMULATIVE
      },
    });
  }

  for (const def of gauges.values()) {
    if (def.pending.size === 0) continue;
    const dataPoints = [...def.pending.values()].map((entry) => ({
      attributes: toOtlpAttributes(entry.labels),
      timeUnixNano,
      asDouble: entry.value,
    }));
    def.pending.clear();

    otlpMetrics.push({
      name: def.name,
      description: def.help,
      unit: "",
      gauge: { dataPoints },
    });
  }

  if (otlpMetrics.length === 0) return null;
  lastFlushTimeNs = nowNs;

  return {
    resourceMetrics: [
      {
        resource: {
          attributes: [
            { key: "service.name", value: { stringValue: getServiceName() } },
            { key: "service.namespace", value: { stringValue: "kridha" } },
            { key: "service.instance.id", value: { stringValue: INSTANCE_ID } },
            {
              key: "deployment.environment",
              value: { stringValue: getDeployEnv() },
            },
          ],
        },
        scopeMetrics: [
          {
            scope: { name: "kridha.metrics", version: "1.0.0" },
            metrics: otlpMetrics,
          },
        ],
      },
    ],
  };
}

/**
 * Parses `OTEL_EXPORTER_OTLP_HEADERS` (`k1=v1,k2=v2`) into a Fetch headers map.
 */
function parseOtlpHeaders(raw: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (!raw) return headers;

  for (const pair of raw.split(",")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const key = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (!key || !val) continue;
    try {
      headers[key] = decodeURIComponent(val);
    } catch {
      headers[key] = val;
    }
  }
  return headers;
}

/**
 * Resolves the target OTLP/HTTP metrics endpoint from standard OpenTelemetry env vars.
 */
function resolveOtlpMetricsUrl(): string | null {
  const explicit = process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT?.trim();
  if (explicit) return explicit;

  const base = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!base) return null;

  const cleaned = base.replace(/\/+$/, "");
  return cleaned.endsWith("/v1/metrics") ? cleaned : `${cleaned}/v1/metrics`;
}

/**
 * Pushes buffered delta metrics to the configured OTLP/HTTP endpoint (OTLP Collector Cloud / Collector).
 * Safe to invoke inside Next.js `after()`; no-ops cleanly when `OTEL_EXPORTER_OTLP_ENDPOINT` is unset.
 */
export async function flushMetricsOtlp(): Promise<void> {
  const url = resolveOtlpMetricsUrl();
  if (!url) return;

  const payload = drainOtlpMetricsPayload();
  if (!payload) return;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: parseOtlpHeaders(process.env.OTEL_EXPORTER_OTLP_HEADERS),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3_000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      logger.warn(
        {
          status: res.status,
          detail: detail.slice(0, 200),
          event: "observability.otlp_metrics_rejected",
        },
        "OTLP metrics push returned non-2xx",
      );
    } else {
      const body = await res.text().catch(() => "");
      if (body.includes("rejectedDataPoints")) {
        logger.warn(
          {
            detail: body.slice(0, 200),
            event: "observability.otlp_metrics_partial_reject",
          },
          "OTLP metrics push partially rejected",
        );
      }
    }
  } catch (err) {
    logger.warn(
      { err, event: "observability.otlp_metrics_failed" },
      "OTLP metrics push failed (fail-open)",
    );
  }
}
