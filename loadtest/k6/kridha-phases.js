import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

const BASE_URL = (
  __ENV.BASE_URL || "https://kridha-marketplace.vercel.app"
).replace(/\/+$/, "");
const PROFILE = (__ENV.PROFILE || "phase_a").toLowerCase();

const healthMs = new Trend("kridha_health_ms", true);
const productsMs = new Trend("kridha_products_ms", true);
const dealsMs = new Trend("kridha_deals_ms", true);
const status429 = new Rate("kridha_status_429");
const status503 = new Rate("kridha_status_503");
const status5xx = new Rate("kridha_status_5xx");
const transportErr = new Counter("kridha_transport_errors");

const COORDS = [
  { lat: 26.713, lng: 83.33, radius: 25 },
  { lat: 26.76, lng: 83.373, radius: 25 },
  { lat: 25.317, lng: 82.973, radius: 30 },
];

const PROFILES = {
  phase_a: {
    vus: 6,
    duration: "60s",
    sleepSec: 1.5,
  },
  phase_b: {
    stages: [
      { duration: "45s", target: 25 },
      { duration: "45s", target: 75 },
      { duration: "45s", target: 150 },
      { duration: "30s", target: 0 },
    ],
    sleepSec: 0.4,
  },
};

const selected = PROFILES[PROFILE] || PROFILES.phase_a;

export const options = selected.stages
  ? {
      scenarios: {
        step_up: {
          executor: "ramping-vus",
          startVUs: 5,
          stages: selected.stages,
          gracefulRampDown: "15s",
        },
      },
      thresholds: {
        kridha_status_5xx: ["rate<0.50"],
      },
    }
  : {
      vus: selected.vus,
      duration: selected.duration,
      thresholds: {
        kridha_status_5xx: ["rate<0.02"],
      },
    };

function recordRes(res, trend) {
  if (res.status === 0) {
    transportErr.add(1);
    return;
  }
  trend.add(res.timings.duration);
  status429.add(res.status === 429);
  status503.add(res.status === 503);
  status5xx.add(res.status >= 500);
}

export default function () {
  const c = COORDS[Math.floor(Math.random() * COORDS.length)];

  const h = http.get(`${BASE_URL}/api/health`, { timeout: "15s" });
  recordRes(h, healthMs);

  const p = http.get(
    `${BASE_URL}/api/products?lat=${c.lat}&lng=${c.lng}&radius=${c.radius}&page=1`,
    { timeout: "15s" },
  );
  recordRes(p, productsMs);

  const d = http.get(
    `${BASE_URL}/api/products/deals?lat=${c.lat}&lng=${c.lng}&radius=${c.radius}`,
    { timeout: "15s" },
  );
  recordRes(d, dealsMs);

  check(p, { "products not 503": (r) => r.status !== 503 });
  sleep(selected.sleepSec);
}
