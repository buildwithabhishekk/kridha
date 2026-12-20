/**
 * Unit tests for serverless Prometheus/OTLP metrics registry and path cardinality normalization.
 */

import {
  drainOtlpMetricsPayload,
  formatPrometheusText,
  metrics,
  normalizeRoutePath,
} from "@/lib/metrics";

describe("normalizeRoutePath (cardinality guard)", () => {
  it("normalizes CUIDs, UUIDs, numeric IDs, and seed IDs to :id", () => {
    expect(normalizeRoutePath("/api/orders/cm9x1234567890abcdefghijk")).toBe(
      "/api/orders/:id",
    );
    expect(
      normalizeRoutePath("/api/orders/550e8400-e29b-41d4-a716-446655440000/cancel"),
    ).toBe("/api/orders/:id/cancel");
    expect(normalizeRoutePath("/api/products/seed-prod-1-basmati-rice")).toBe(
      "/api/products/:id",
    );
    expect(normalizeRoutePath("/api/products/12345")).toBe("/api/products/:id");
  });

  it("preserves static route segments unchanged", () => {
    expect(normalizeRoutePath("/api/cart/checkout")).toBe("/api/cart/checkout");
    expect(normalizeRoutePath("/api/webhooks/razorpay")).toBe(
      "/api/webhooks/razorpay",
    );
  });
});

describe("metrics registry — Prometheus exposition & OTLP delta push", () => {
  beforeEach(() => {
    metrics.reset();
  });

  it("formats counters and monotonic histogram buckets in valid Prometheus 0.0.4 text", () => {
    metrics.httpRequest("POST", "/api/orders/cm9x1234567890abcdefghijk", 201, 42);
    metrics.httpRequest("POST", "/api/orders/cm9x9999999999abcdefghijk", 409, 120);
    metrics.paymentEvent("verify_ok");

    const text = formatPrometheusText();
    expect(text).toContain("# TYPE kridha_http_requests_total counter");
    expect(text).toContain(
      'kridha_http_requests_total{method="POST",route="/api/orders/:id",status_class="2xx"} 1',
    );
    expect(text).toContain(
      'kridha_http_requests_total{method="POST",route="/api/orders/:id",status_class="4xx"} 1',
    );
    expect(text).toContain("# TYPE kridha_http_request_duration_ms histogram");
    expect(text).toContain(
      'kridha_http_request_duration_ms_bucket{le="50",method="POST",route="/api/orders/:id"} 1',
    );
    expect(text).toContain(
      'kridha_http_request_duration_ms_bucket{le="250",method="POST",route="/api/orders/:id"} 2',
    );
    expect(text).toContain(
      'kridha_http_request_duration_ms_count{method="POST",route="/api/orders/:id"} 2',
    );
    expect(text).toContain(
      'kridha_http_request_duration_ms_sum{method="POST",route="/api/orders/:id"} 162',
    );
    expect(text).toContain('kridha_payments_events_total{event="verify_ok"} 1');
  });

  it("drains OTLP delta batches once while preserving cumulative Prometheus counters", () => {
    metrics.orderEvent("created");
    metrics.httpRequest("GET", "/api/health", 200, 12);

    const firstBatch = drainOtlpMetricsPayload();
    expect(firstBatch).not.toBeNull();
    expect(firstBatch).toHaveProperty("resourceMetrics");

    // Second drain with no new events returns null (zero duplicate delta pushes)
    expect(drainOtlpMetricsPayload()).toBeNull();

    // Cumulative Prometheus exposition still retains the counts
    expect(formatPrometheusText()).toContain(
      'kridha_orders_events_total{event="created"} 1',
    );
  });
});
