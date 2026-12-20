import Link from "next/link";
import { Database, Layers, ShieldCheck, Truck, ArrowRight } from "lucide-react";

const HIGHLIGHTS = [
  {
    icon: Truck,
    title: "Logistics-Lite Self-Pickup",
    desc: "Removing last-mile delivery unlocks ₹1,000 micro-wholesale orders directly from nearby mills, dairies, and grain traders.",
  },
  {
    icon: Database,
    title: "Backend-First Invariants",
    desc: "Pessimistic row locking, PostGIS spatial discovery, atomic refresh rotation, and idempotent two-phase Razorpay settlement.",
  },
  {
    icon: Layers,
    title: "Hindi-First Accessibility",
    desc: "Built for Tier-2/3 Uttar Pradesh kirana shop owners with phone+PIN auth, bilingual product labels, and IST pickup slots.",
  },
];

const PRINCIPLES = [
  "Sorted SELECT ... FOR UPDATE locks for zero overselling and zero deadlocks",
  "PostGIS WGS-84 spatial radius discovery with GiST + pg_trgm indexes",
  "Two-phase advance + pickup payment with server-side HMAC verification",
  "OpenTelemetry tracing + delta OTLP Prometheus metrics on Vercel serverless",
];

export default function KridhaStoryPage() {
  return (
    <div className="min-h-screen bg-background-DEFAULT dark:bg-background-dark">
      {/* Hero */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-16 pb-12">
        <p className="text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-3">
          The Origin Story
        </p>
        <h1 className="text-display-sm md:text-display-md font-bold text-[var(--color-text)] mb-4 max-w-3xl">
          From Industrial Reliability Systems to Hyperlocal Commerce.
        </h1>
        <p className="text-body-md text-muted-DEFAULT dark:text-muted-dark max-w-2xl leading-relaxed">
          Kridha applies deterministic edge-failure engineering to Tier-2 Indian
          wholesale commerce—replacing informal phone negotiations with verified
          local suppliers, transparent price tiers, and protected two-phase
          self-pickup payments.
        </p>
      </section>

      {/* Core architecture summary */}
      <section className="border-y border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-2 gap-10 items-start">
          <div>
            <h2 className="text-h3 font-bold text-[var(--color-text)] mb-4">
              Built as a Trust Layer
            </h2>
            <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark mb-5 leading-relaxed">
              We didn&apos;t build another delivery app. Kridha guarantees stock
              accuracy, verified counterparties, and server-side payment
              reconciliation so small kirana owners can source locally with
              confidence.
            </p>
            <ul className="space-y-3">
              {PRINCIPLES.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-label-sm text-[var(--color-text)]"
                >
                  <ShieldCheck className="w-4 h-4 text-kridha-primary flex-shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5">
              <p className="text-h3 font-bold text-kridha-primary">22</p>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
                Relational Prisma Models
              </p>
            </div>
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5">
              <p className="text-h3 font-bold text-kridha-primary">AES-256</p>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
                GCM Bank &amp; KYC Encryption
              </p>
            </div>
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5">
              <p className="text-h3 font-bold text-kridha-primary">100%</p>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
                HttpOnly Cookie Auth
              </p>
            </div>
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5">
              <p className="text-h3 font-bold text-kridha-primary">OTLP</p>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
                Serverless Traces &amp; Metrics
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Differentiators */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {HIGHLIGHTS.map((h) => {
            const Icon = h.icon;
            return (
              <div
                key={h.title}
                className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-6"
              >
                <div className="w-10 h-10 rounded-lg bg-kridha-secondary dark:bg-kridha-primary/15 flex items-center justify-center text-kridha-primary mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-label-lg font-bold text-[var(--color-text)] mb-2">
                  {h.title}
                </h3>
                <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                  {h.desc}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link
            href="/products"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-kridha-primary text-white text-label-sm font-semibold hover:bg-kridha-primary-hover transition-colors"
          >
            Explore Products
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/engineering"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-border-DEFAULT dark:border-border-dark text-[var(--color-text)] text-label-sm font-semibold hover:border-kridha-primary transition-colors"
          >
            Read Architecture
          </Link>
        </div>
      </section>
    </div>
  );
}
