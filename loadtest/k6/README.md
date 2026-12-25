# Kridha Production k6 Load Suite

Low-resource k6 benchmarks targeting `https://kridha-marketplace.vercel.app` across real public/webhook paths without bypassing middleware, Redis, or PostgreSQL.

## Pre-Flight (Do Not Skip)
1. Ensure no chaos rules are active (`CHAOS_ENABLED` off or all `kridha:chaos:*` keys cleared).
2. Snapshot baseline metrics before the run:
   ```cmd
   curl -s -H "Authorization: Bearer %METRICS_SECRET%" https://kridha-marketplace.vercel.app/api/metrics > loadtest\k6\metrics-before.txt
   ```
3. Run from a single regional runner (ideally `ap-south-1` / Mumbai) to keep client-side RTT realistic and avoid burning free-tier quotas.

## Run
```cmd
k6 run -e BASE_URL=https://kridha-marketplace.vercel.app loadtest\k6\kridha-production.js
```

Optional webhook burst test (uses intentionally invalid signature on a non-mutating rejection path; avoid spamming real captured events):
```cmd
k6 run -e BASE_URL=https://kridha-marketplace.vercel.app -e ENABLE_WEBHOOK_BURST=1 loadtest\k6\kridha-production.js
```

## Post-Flight
1. Snapshot metrics after the run:
   ```cmd
   curl -s -H "Authorization: Bearer %METRICS_SECRET%" https://kridha-marketplace.vercel.app/api/metrics > loadtest\k6\metrics-after.txt
   ```
2. Record from `summary.json` + `metrics-before.txt` / `metrics-after.txt`:
   - `/api/products` & `/api/products/deals` p50/p95/p99 and `2xx` vs `429` vs `5xx`
   - `/api/health` warm vs cold duration and region (`iad1` vs `bom1`)
   - Rate-limit onset (`429` rate) and fail-open `kridha_redis_errors_total` delta
   - `kridha_db_errors_total` / `kridha_payment_errors_total` deltas
