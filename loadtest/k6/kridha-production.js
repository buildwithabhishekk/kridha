import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

const BASE_URL = (__ENV.BASE_URL || "https://kridha-marketplace.vercel.app").replace(/\/+$/, "");
const ENABLE_WEBHOOK_BURST = __ENV.ENABLE_WEBHOOK_BURST === "1";

const productsLatency = new Trend("kridha_products_p95_ms", true);
const dealsLatency = new Trend("kridha_deals_p95_ms", true);
const healthLatency = new Trend("kridha_health_ms", true);
const webhookLatency = new Trend("kridha_webhook_ms", true);
const rateLimitedRate = new Rate("kridha_rate_limited_429");
const serverErrorRate = new Rate("kridha_server_errors_5xx");
const webhookRejections = new Counter("kridha_webhook_rejected_200_or_400");

const COORDS = [
  { lat: 26.713, lng: 83.33, radius: 25 },
  { lat: 26.76, lng: 83.373, radius: 25 },
  { lat: 25.317, lng: 82.973, radius: 30 },
];

export const options = {
  scenarios: {
    smoke: {
      executor: "constant-vus",
      vus: 3,
      duration: "30s",
      exec: "smokeFlow",
      tags: { scenario: "smoke" },
    },
    catalog_ramp: {
      executor: "ramping-vus",
      startTime: "35s",
      startVUs: 5,
      stages: [
        { duration: "60s", target: 25 },
        { duration: "60s", target: 50 },
        { duration: "30s", target: 0 },
      ],
      exec: "catalogFlow",
      tags: { scenario: "catalog_ramp" },
    },
    ...(ENABLE_WEBHOOK_BURST && {
      webhook_burst: {
        executor: "per-vu-iterations",
        startTime: "230s",
        vus: 5,
        iterations: 6,
        exec: "webhookSigCheckFlow",
        tags: { scenario: "webhook_burst" },
      },
    }),
    soak: {
      executor: "constant-vus",
      startTime: "250s",
      vus: 12,
      duration: "5m",
      exec: "catalogFlow",
      tags: { scenario: "soak" },
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.25"], // accounts for expected 429s during ramp; 5xx tracked separately
    kridha_server_errors_5xx: ["rate<0.02"],
    kridha_products_p95_ms: ["p(95)<2500"],
    kridha_deals_p95_ms: ["p(95)<2500"],
  },
};

function recordCommon(res) {
  rateLimitedRate.add(res.status === 429);
  serverErrorRate.add(res.status >= 500);
}

export function smokeFlow() {
  const h = http.get(`${BASE_URL}/api/health`, { tags: { endpoint: "health" } });
  healthLatency.add(h.timings.duration);
  recordCommon(h);
  check(h, { "health reachable": (r) => r.status === 200 || r.status === 503 });
  sleep(2);
}

export function catalogFlow() {
  const c = COORDS[Math.floor(Math.random() * COORDS.length)];
  const p = http.get(
    `${BASE_URL}/api/products?lat=${c.lat}&lng=${c.lng}&radius=${c.radius}&page=1`,
    { tags: { endpoint: "products" } },
  );
  productsLatency.add(p.timings.duration);
  recordCommon(p);
  check(p, { "products non-5xx": (r) => r.status < 500 });

  const d = http.get(
    `${BASE_URL}/api/products/deals?lat=${c.lat}&lng=${c.lng}&radius=${c.radius}`,
    { tags: { endpoint: "deals" } },
  );
  dealsLatency.add(d.timings.duration);
  recordCommon(d);
  check(d, { "deals non-5xx": (r) => r.status < 500 });

  sleep(1);
}

export function webhookSigCheckFlow() {
  const payload = JSON.stringify({ event: "payment.captured", payload: {} });
  const res = http.post(`${BASE_URL}/api/webhooks/razorpay`, payload, {
    headers: {
      "Content-Type": "application/json",
      "x-razorpay-signature": "loadtest_invalid_sig",
    },
    tags: { endpoint: "webhook_razorpay" },
  });
  webhookLatency.add(res.timings.duration);
  recordCommon(res);
  if (res.status === 200 || res.status === 400 || res.status === 401) {
    webhookRejections.add(1);
  }
  sleep(0.5);
}

export function handleSummary(data) {
  return {
    "loadtest/k6/summary.json": JSON.stringify(data, null, 2),
  };
}
