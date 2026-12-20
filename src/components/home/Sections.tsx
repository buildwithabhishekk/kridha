import {
  Database,
  Layers,
  Lock,
  Activity,
  ShieldCheck,
  Zap,
  Globe,
  CreditCard,
} from "lucide-react";

const BUILD_PILLARS = [
  {
    step: "01",
    title: "Domain-First Schema & Invariants",
    body: "22 relational PostgreSQL models decomposing multi-seller checkouts into one financial Order and independent per-seller SubOrders with strict FSM transitions.",
  },
  {
    step: "02",
    title: "Geospatial Discovery with PostGIS",
    body: "Generated WGS-84 geography Point column + GiST spatial index and pg_trgm GIN indexes power sub-100ms radius and bilingual Hindi/English search.",
  },
  {
    step: "03",
    title: "Pessimistic Locking & Atomic Money",
    body: "Sorted SELECT ... FOR UPDATE row locks eliminate inventory oversells and deadlocks; Razorpay Checkout verification + webhook P2002 deduplication ensure exactly-once capture.",
  },
  {
    step: "04",
    title: "Serverless-Native Observability",
    body: "OpenTelemetry (@vercel/otel) distributed traces, delta OTLP/HTTP Prometheus-compatible metrics flushed via Next.js after(), and trace-correlated Pino JSON logs.",
  },
];

const HIGHLIGHTS = [
  {
    icon: Database,
    title: "Supabase PostgreSQL + PostGIS",
    desc: "Transaction-pooled Serverless pg.Pool (max 3/lambda), GiST radius search, and deterministic idempotent dev seeding.",
  },
  {
    icon: Lock,
    title: "Hardened Auth & Field Encryption",
    desc: "HttpOnly rotating refresh families with atomic CAS, Argon2id PINs, and AES-256-GCM encryption for seller bank and KYC columns.",
  },
  {
    icon: CreditCard,
    title: "Two-Phase Razorpay Pipeline",
    desc: "Server-side HMAC + amount/INR verification on Checkout plus idempotent webhook handling across all 8 lifecycle events.",
  },
  {
    icon: Activity,
    title: "OpenTelemetry + Prometheus OTLP",
    desc: "Zero broken pull-scraping on Vercel: delta OTLP metrics push in after() + Bearer-protected /api/metrics exposition.",
  },
  {
    icon: Zap,
    title: "Dual-Mode Upstash Redis",
    desc: "Cache-aside product feeds with 3dp geo-rounding and 3-layer sliding-window rate limiting (IP, account, global).",
  },
  {
    icon: ShieldCheck,
    title: "Defense-in-Depth AuthZ",
    desc: "Independent JWT verification inside every user and admin route handler, buyer-only OTP visibility, and user-scoped Cloudinary assets.",
  },
  {
    icon: Layers,
    title: "Clean Layered Architecture",
    desc: "Thin App Router handlers delegating to pure services and repositories with typed Zod v4 schemas and AppError codes.",
  },
  {
    icon: Globe,
    title: "Bilingual Hindi + English UX",
    desc: "Strict allowlisted next-intl locale resolution and IST-accurate pickup windows and refund tiers.",
  },
];

export function HowIBuiltKridha() {
  return (
    <section className="py-16 bg-[var(--color-surface)] dark:bg-surface-dark border-b border-border-DEFAULT dark:border-border-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-10">
          <p className="text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-2">
            Engineering Overview
          </p>
          <h1 className="text-h2 font-bold text-[var(--color-text)] mb-3">
            How Kridha Is Engineered
          </h1>
          <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark max-w-2xl">
            Built for Vercel serverless deployment with database-enforced invariants,
            defense-in-depth security, and real-time OpenTelemetry observability.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {BUILD_PILLARS.map((p) => (
            <div
              key={p.step}
              className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5"
            >
              <span className="text-xs font-mono font-bold text-kridha-primary">
                STEP {p.step}
              </span>
              <h3 className="text-label-lg font-bold text-[var(--color-text)] mt-1 mb-2">
                {p.title}
              </h3>
              <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                {p.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function EngineeringHighlights() {
  return (
    <section className="py-16 bg-background-DEFAULT dark:bg-background-dark border-b border-border-DEFAULT dark:border-border-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-10">
          <p className="text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-2">
            Core Capabilities
          </p>
          <h2 className="text-h2 font-bold text-[var(--color-text)]">
            Production Reliability Pillars
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-5"
              >
                <Icon className="w-5 h-5 text-kridha-primary mb-3" />
                <h3 className="text-label-md font-bold text-[var(--color-text)] mb-1.5">
                  {item.title}
                </h3>
                <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
