import { ShieldCheck, Server, KeyRound, Lock } from "lucide-react";

const ARCH_LAYERS = [
  {
    layer: "Edge / Proxy",
    detail:
      "src/proxy.ts enforces 3-layer Upstash sliding-window rate limits, admin/user route gates, and returns clean 401s for Axios silent refresh.",
  },
  {
    layer: "API Routes + Zod v4",
    detail:
      "Thin Next.js 16 Route Handlers validate inputs with sanitized Zod schemas, verify JWT cookies independently, and emit trace-correlated Pino logs + OTLP metrics.",
  },
  {
    layer: "Services & State Machine",
    detail:
      "Order, cart, auth, and payment services enforce FSM transitions, server-only pricing/deals/refund tiers, and atomic transactions.",
  },
  {
    layer: "Data & External Integrations",
    detail:
      "Supabase PostgreSQL + PostGIS (max 3 pooled connections/lambda), Upstash Redis cache/ratelimit, Razorpay Checkout + Webhooks, and user-scoped Cloudinary.",
  },
];

const SECURITY_CONTROLS = [
  {
    title: "Atomic Refresh Rotation",
    category: "Auth",
    summary:
      "SHA-256 hashed refresh tokens rotated with CAS (revoked: false) + 5s same-IP grace window and family-level theft revocation.",
  },
  {
    title: "AES-256-GCM Field Encryption",
    category: "Data",
    summary:
      "Seller accountNumber, PAN, GST, and IFSC are encrypted at rest with unique 96-bit IVs; only SUPER_ADMIN sees unmasked values.",
  },
  {
    title: "Independent Route-Level AuthZ",
    category: "Access",
    summary:
      "Both getUser() and getAdmin() verify HS256 JWT cookies directly inside route handlers — zero reliance on spoofable proxy headers.",
  },
  {
    title: "Buyer-Only Handoff OTP",
    category: "Payments",
    summary:
      "CSPRNG deliveryOtp is stripped from GET /api/orders/[id] for sellers/admins and verified under SELECT ... FOR UPDATE with a 3-attempt dispute lock.",
  },
  {
    title: "Server-Verified Razorpay Flow",
    category: "Payments",
    summary:
      "Length-safe timingSafeEqual HMAC checks, paise amount + INR validation, and atomic DB P2002 webhook idempotency across all 8 events.",
  },
  {
    title: "Scoped Media Ownership",
    category: "Storage",
    summary:
      "Cloudinary uploads are signed under kridha/<folder>/<userId> and DELETE /api/upload/destroy enforces strict caller ownership.",
  },
];

export function ArchitecturePreview() {
  return (
    <section className="py-16 bg-[var(--color-surface)] dark:bg-surface-dark border-b border-border-DEFAULT dark:border-border-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-2">
          <Server className="w-4 h-4" />
          System Architecture
        </div>
        <h2 className="text-h2 font-bold text-[var(--color-text)] mb-8">
          Request &amp; Data Flow
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ARCH_LAYERS.map((item, idx) => (
            <div
              key={item.layer}
              className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark p-5"
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-kridha-primary/15 text-kridha-primary text-xs font-bold">
                  {idx + 1}
                </span>
                <h3 className="text-label-md font-bold text-[var(--color-text)]">
                  {item.layer}
                </h3>
              </div>
              <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SecurityHighlights() {
  return (
    <section className="py-16 bg-background-DEFAULT dark:bg-background-dark border-b border-border-DEFAULT dark:border-border-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-kridha-primary uppercase tracking-widest mb-2">
            <ShieldCheck className="w-4 h-4" />
            Security Posture
          </div>
          <h2 className="text-h2 font-bold text-[var(--color-text)] mb-2">
            Security Highlights
          </h2>
          <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark max-w-2xl">
            Every high-risk path enforces its invariant at the database or
            cryptographic boundary, monitored via OpenTelemetry traces and
            Prometheus security counters.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SECURITY_CONTROLS.map((ctrl) => (
            <div
              key={ctrl.title}
              className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-5"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1.5 text-label-md font-bold text-[var(--color-text)]">
                  {ctrl.category === "Auth" ? (
                    <KeyRound className="w-4 h-4 text-kridha-primary" />
                  ) : (
                    <Lock className="w-4 h-4 text-kridha-primary" />
                  )}
                  {ctrl.title}
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary">
                  {ctrl.category}
                </span>
              </div>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                {ctrl.summary}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
