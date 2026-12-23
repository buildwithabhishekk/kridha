import {
  drainOtlpMetricsPayload,
  flushMetricsOtlp,
  formatPrometheusText,
  metrics,
} from "@/lib/metrics";
import { logger } from "@/lib/logger";

describe("Phase 18 service telemetry metrics (Payment, DB, Redis, Health)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    metrics.reset();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test("emits bounded-label Prometheus counters, histograms, and health gauges", () => {
    metrics.paymentError("create_order", "razorpay_api");
    metrics.paymentError("webhook", "dispute");
    metrics.paymentDuration("create_order", 420);
    metrics.dbError("query", "pool_exhausted");
    metrics.redisError("ratelimit");
    metrics.dependencyUp("postgres", true);
    metrics.dependencyUp("redis", false);

    const prom = formatPrometheusText();

    expect(prom).toContain(
      'kridha_payment_errors_total{operation="create_order",reason="razorpay_api"} 1',
    );
    expect(prom).toContain(
      'kridha_payment_errors_total{operation="webhook",reason="dispute"} 1',
    );
    expect(prom).toContain(
      'kridha_payment_duration_ms_count{operation="create_order"} 1',
    );
    expect(prom).toContain(
      'kridha_db_errors_total{code="pool_exhausted",operation="query"} 1',
    );
    expect(prom).toContain(
      'kridha_redis_errors_total{operation="ratelimit"} 1',
    );
    expect(prom).toContain("# TYPE kridha_health_dependency_up gauge");
    expect(prom).toContain(
      'kridha_health_dependency_up{dependency="postgres"} 1',
    );
    expect(prom).toContain('kridha_health_dependency_up{dependency="redis"} 0');
  });

  test("drains OTLP cumulative payload with gauges, empty units, and monotonic timestamps", () => {
    metrics.dbError("health", "connection");
    metrics.dependencyUp("postgres", false);

    const first = drainOtlpMetricsPayload() as {
      resourceMetrics: Array<{
        resource: { attributes: Array<{ key: string; value: { stringValue: string } }> };
        scopeMetrics: Array<{
          metrics: Array<{
            name: string;
            unit: string;
            sum?: {
              aggregationTemporality: number;
              dataPoints: Array<{ startTimeUnixNano: string; timeUnixNano: string; asInt: string }>;
            };
            gauge?: { dataPoints: Array<{ asDouble: number }> };
          }>;
        }>;
      }>;
    };

    expect(first).not.toBeNull();
    const resAttrs = first.resourceMetrics[0].resource.attributes;
    expect(resAttrs.some((a) => a.key === "service.instance.id")).toBe(true);

    const list = first.resourceMetrics[0].scopeMetrics[0].metrics;
    const dbMetric = list.find((m) => m.name === "kridha_db_errors_total");
    const gaugeMetric = list.find(
      (m) => m.name === "kridha_health_dependency_up",
    );

    expect(dbMetric?.sum?.dataPoints[0]).toBeDefined();
    expect(dbMetric?.sum?.aggregationTemporality).toBe(2);
    expect(dbMetric?.unit).toBe("");
    expect(gaugeMetric?.unit).toBe("");
    expect(
      BigInt(dbMetric!.sum!.dataPoints[0].timeUnixNano) >
        BigInt(dbMetric!.sum!.dataPoints[0].startTimeUnixNano),
    ).toBe(true);
    expect(gaugeMetric?.gauge?.dataPoints[0].asDouble).toBe(0);

    // Second drain without new observations returns null
    expect(drainOtlpMetricsPayload()).toBeNull();

    // Subsequent increment exports cumulative total (2) with same startTimeUnixNano
    metrics.dbError("health", "connection");
    const second = drainOtlpMetricsPayload() as typeof first;
    const secondDb = second.resourceMetrics[0].scopeMetrics[0].metrics.find(
      (m) => m.name === "kridha_db_errors_total",
    );
    expect(secondDb?.sum?.dataPoints[0].asInt).toBe("2");
  });

  test("flushMetricsOtlp decodes Basic%20 header and fails open with warning on non-2xx", async () => {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT =
      "https://otlp-gateway-prod-ap-south-1.grafana.net/otlp";
    process.env.OTEL_EXPORTER_OTLP_HEADERS = "Authorization=Basic%20dGVzdDp0b2tlbg==";

    const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => logger);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "invalid credentials",
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    metrics.redisError("cache_lock");
    await expect(flushMetricsOtlp()).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [
      string,
      { headers: Record<string, string> },
    ];
    expect(url).toBe(
      "https://otlp-gateway-prod-ap-south-1.grafana.net/otlp/v1/metrics",
    );
    expect(init.headers.Authorization).toBe("Basic dGVzdDp0b2tlbg==");
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
