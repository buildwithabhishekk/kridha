import { Gauge, CheckCircle2 } from "lucide-react";

const CHALLENGES = [
  {
    problem: "Concurrent Stock Overselling & Deadlocks",
    solution:
      "Sorted `SELECT ... FOR UPDATE` row locks by `productId` inside Prisma transactions prevent both overselling and cyclic AB-BA deadlocks.",
  },
  {
    problem: "Dual-Path Payment Races (Checkout Verify vs. Webhook)",
    solution:
      "Both `POST /api/payments/verify` and `POST /api/webhooks/razorpay` share one conditional `updateMany({ where: { id, status: 'PENDING' } })` guard.",
  },
  {
    problem: "Serverless DB Connection Exhaustion",
    solution:
      "Supabase Transaction Pooler (`DATABASE_URL`) paired with a `globalThis`-cached `pg.Pool` capped at `max: 3` per Vercel lambda and `allowExitOnIdle: true`.",
  },
  {
    problem: "Observability on Ephemeral Serverless",
    solution:
      "OpenTelemetry tracing (`@vercel/otel`), rolling Redis telemetry buckets, and `/api/internal/health` probes feed an AWS EventBridge + Lambda monitor wired to our Incident Management System with zero added request latency.",
  },
];

const METRICS = [
  { label: "Unit Test Suite", value: "60 / 60", note: "Pricing, FSM, AES-GCM, IST, Razorpay, Metrics" },
  { label: "Spatial Search", value: "PostGIS GiST", note: "ST_DWithin + KNN <-> distance sort" },
  { label: "Pool Cap (Prod)", value: "3 conns/λ", note: "Supabase Free Tier safe under burst" },
  { label: "Webhook Guarantee", value: "Exactly-Once", note: "DB @unique P2002 + namespaced event keys" },
];

export function EngineeringChallengesSolved() {
  return (
    <section className="py-16 bg-[var(--color-surface)] dark:bg-surface-dark border-b border-border-DEFAULT dark:border-border-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <p className="text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-2">
          Hard Problems Solved
        </p>
        <h2 className="text-h2 font-bold text-[var(--color-text)] mb-8">
          Engineering Challenges &amp; Invariants
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CHALLENGES.map((c) => (
            <div
              key={c.problem}
              className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5"
            >
              <div className="flex items-start gap-2.5 mb-2">
                <CheckCircle2 className="w-4 h-4 text-kridha-primary flex-shrink-0 mt-0.5" />
                <h3 className="text-label-md font-bold text-[var(--color-text)]">
                  {c.problem}
                </h3>
              </div>
              <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed pl-6">
                {c.solution}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PerformanceTesting() {
  return (
    <section className="py-16 bg-background-DEFAULT dark:bg-background-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-2">
          <Gauge className="w-4 h-4" />
          Verification &amp; Scale
        </div>
        <h2 className="text-h2 font-bold text-[var(--color-text)] mb-8">
          Reliability Benchmarks
        </h2>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {METRICS.map((m) => (
            <div
              key={m.label}
              className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-5"
            >
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mb-1">
                {m.label}
              </p>
              <p className="text-h4 font-bold text-kridha-primary">{m.value}</p>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-1.5">
                {m.note}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
