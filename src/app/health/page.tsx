"use client";

/**
 * Live System Health & Infrastructure Status Page (`/health`).
 *
 * - Keeps `<Navbar />` and `<Footer />` intact for effortless navigation back home.
 * - Zero `useEffect`: driven declaratively by TanStack Query (`refetchInterval: 10_000`).
 * - Theme-aware (Light & Dark), bilingual (Hindi & English), with crisp SVG telemetry visuals.
 */

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Database,
  Zap,
  Server,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Activity,
  Clock,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { useLangStore } from "@/stores/langStore";

type HealthStatus = "ok" | "degraded" | "down" | "checking";

interface HealthPayload {
  status: HealthStatus;
  db: "ok" | "down" | "checking";
  redis: "ok" | "down" | "checking";
  latencyMs: number;
  checkedAt: string;
}

async function fetchHealthStatus(): Promise<HealthPayload> {
  const started = performance.now();
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const json = await res.json();
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return {
      status: (json.status as HealthStatus) ?? (res.ok ? "ok" : "down"),
      db: json.db === "ok" ? "ok" : "down",
      redis: json.redis === "ok" ? "ok" : "down",
      latencyMs,
      checkedAt: new Date().toLocaleTimeString(),
    };
  } catch {
    return {
      status: "down",
      db: "down",
      redis: "down",
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      checkedAt: new Date().toLocaleTimeString(),
    };
  }
}

function StatusEmblem({ status }: { status: HealthStatus }) {
  const ringStroke =
    status === "ok"
      ? "#10B981"
      : status === "degraded"
        ? "#F59E0B"
        : status === "down"
          ? "#EF4444"
          : "#2A9D8F";

  return (
    <div className="relative w-16 h-16 flex-shrink-0">
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full"
        role="img"
        aria-label={`System status: ${status}`}
      >
        <circle
          cx="32"
          cy="32"
          r="28"
          fill={ringStroke}
          fillOpacity="0.12"
          stroke={ringStroke}
          strokeWidth="2.5"
        />
        <circle
          cx="32"
          cy="32"
          r="21"
          fill="none"
          stroke={ringStroke}
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        {status === "ok" && (
          <path
            d="M22 33 L29 40 L43 25"
            fill="none"
            stroke={ringStroke}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {status === "degraded" && (
          <>
            <path
              d="M32 21 L32 35"
              stroke={ringStroke}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="32" cy="42" r="2.2" fill={ringStroke} />
          </>
        )}
        {status === "down" && (
          <path
            d="M24 24 L40 40 M40 24 L24 40"
            stroke={ringStroke}
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        )}
        {status === "checking" && (
          <path
            d="M19 32 L26 32 L29 24 L35 40 L38 32 L45 32"
            fill="none"
            stroke={ringStroke}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
}

function SignalBars({ state }: { state: "ok" | "degraded" | "down" | "checking" }) {
  const fill =
    state === "ok"
      ? "fill-emerald-500"
      : state === "degraded"
        ? "fill-amber-500"
        : state === "down"
          ? "fill-rose-500"
          : "fill-gray-300 dark:fill-gray-600";

  const heights = [10, 14, 12, 16, 15, 18, 16, 18, 17, 18];
  return (
    <svg
      viewBox="0 0 116 20"
      className="w-28 h-5"
      aria-hidden="true"
    >
      {heights.map((h, i) => (
        <rect
          key={i}
          x={i * 12}
          y={20 - h}
          width="8"
          height={h}
          rx="2"
          className={
            state === "degraded" && i >= 7
              ? "fill-amber-500/40"
              : state === "down" && i >= 4
                ? "fill-rose-500/30"
                : fill
          }
        />
      ))}
    </svg>
  );
}

export default function HealthPage() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const { data, isFetching, refetch } = useQuery<HealthPayload>({
    queryKey: ["system-health"],
    queryFn: fetchHealthStatus,
    refetchInterval: 10_000,
    refetchOnWindowFocus: false,
  });

  const health: HealthPayload = data ?? {
    status: "checking",
    db: "checking",
    redis: "checking",
    latencyMs: 0,
    checkedAt: "—",
  };

  const headline =
    health.status === "ok"
      ? hi
        ? "सभी सिस्टम सामान्य रूप से काम कर रहे हैं"
        : "All Systems Operational"
      : health.status === "degraded"
        ? hi
          ? "कैश आंशिक रूप से प्रभावित (फेल-ओपन सक्रिय)"
          : "Degraded Cache — Core API Operational"
        : health.status === "down"
          ? hi
            ? "सेवा बाधित है"
            : "Service Disruption Detected"
          : hi
            ? "सिस्टम की स्थिति जाँची जा रही है..."
            : "Checking Live Infrastructure...";

  const bannerTone =
    health.status === "ok"
      ? "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/20"
      : health.status === "degraded"
        ? "border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/20"
        : health.status === "down"
          ? "border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/20"
          : "border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark";

  const services: Array<{
    name: string;
    role: string;
    icon: typeof Database;
    state: "ok" | "degraded" | "down" | "checking";
    badge: string;
    detail: string;
  }> = [
    {
      name: "Supabase PostgreSQL + PostGIS",
      role: hi
        ? "प्राइमरी रिलेशनल डेटाबेस व स्थानिक खोज"
        : "Primary ACID store & WGS-84 spatial radius engine",
      icon: Database,
      state: health.db,
      badge:
        health.db === "ok"
          ? hi
            ? "कनेक्टेड"
            : "Operational"
          : health.db === "checking"
            ? hi
              ? "जाँच जारी"
              : "Checking"
            : hi
              ? "ऑफ़लाइन"
              : "Offline",
      detail:
        health.db === "ok"
          ? hi
            ? "SELECT 1 प्रोब सफल · PgBouncer पूल सक्रिय"
            : "SELECT 1 probe healthy · Transaction pooler ready"
          : hi
            ? "डेटाबेस कनेक्शन अनुपलब्ध"
            : "Database probe failed",
    },
    {
      name: "Upstash Redis",
      role: hi
        ? "कैश-असाइड फ़ीड व 3-लेयर रेट लिमिटिंग"
        : "Cache-aside product feeds & 3-layer sliding rate limits",
      icon: Zap,
      state:
        health.redis === "ok"
          ? "ok"
          : health.redis === "checking"
            ? "checking"
            : "degraded",
      badge:
        health.redis === "ok"
          ? hi
            ? "कनेक्टेड"
            : "Operational"
          : health.redis === "checking"
            ? hi
              ? "जाँच जारी"
              : "Checking"
            : hi
              ? "फेल-ओपन मोड"
              : "Fail-Open",
      detail:
        health.redis === "ok"
          ? hi
            ? "PING → PONG सफल · कैश सक्रिय"
            : "PING → PONG healthy · Low-latency cache active"
          : hi
            ? "Redis बंद होने पर भी ऐप सीधे DB से सुरक्षित चलता है"
            : "Fail-open active — reads bypass cache directly to Postgres",
    },
    {
      name: "Next.js 16 API Runtime",
      role: hi
        ? "सर्वरलेस रूट हैंडलर, Auth व OTLP टेलीमेट्री"
        : "Serverless route handlers, JWT proxy & OTLP telemetry",
      icon: Server,
      state: health.status,
      badge:
        health.status === "ok"
          ? hi
            ? "लाइव"
            : "Healthy"
          : health.status === "degraded"
            ? hi
              ? "आंशिक"
              : "Degraded"
            : health.status === "checking"
              ? hi
                ? "जाँच जारी"
                : "Checking"
              : hi
                ? "बंद"
                : "Down",
      detail:
        health.latencyMs > 0
          ? hi
            ? `प्रतिक्रिया समय: ${health.latencyMs} ms · हर 10 सेकंड में स्वतः अपडेट`
            : `Health probe RTT: ${health.latencyMs} ms · Auto-polled every 10s`
          : hi
            ? "प्रोब चल रहा है..."
            : "Measuring endpoint latency...",
    },
  ];

  const badgeTone = (s: "ok" | "degraded" | "down" | "checking") => {
    if (s === "ok") {
      return "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
    }
    if (s === "degraded") {
      return "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800";
    }
    if (s === "down") {
      return "bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800";
    }
    return "bg-gray-100 dark:bg-gray-800 text-muted-DEFAULT dark:text-muted-dark border-border-DEFAULT dark:border-border-dark";
  };

  return (
    <div className="min-h-screen flex flex-col bg-background-DEFAULT dark:bg-background-dark text-[var(--color-text)]">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {/* Back breadcrumb + Refresh */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-DEFAULT dark:text-muted-dark hover:text-kridha-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {hi ? "होम पर वापस जाएं" : "Back to Home"}
          </Link>

          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-xs font-semibold text-[var(--color-text)] hover:border-kridha-primary hover:text-kridha-primary transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
            />
            {hi ? "अभी जांचें" : "Refresh"}
          </button>
        </div>

        {/* Hero Status Banner */}
        <section
          className={`rounded-2xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 ${bannerTone}`}
        >
          <StatusEmblem status={health.status} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-kridha-primary">
                {hi ? "Kridha लाइव मॉनिटर" : "Kridha Live Telemetry"}
              </span>
              {health.latencyMs > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-surface)] dark:bg-background-dark border border-border-DEFAULT dark:border-border-dark text-[11px] font-mono font-semibold text-[var(--color-text)]">
                  <Activity className="w-3 h-3 text-kridha-primary" />
                  {health.latencyMs} ms
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
              {headline}
            </h1>
            <p className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {hi ? "अंतिम जाँच:" : "Last checked:"} {health.checkedAt}
              </span>
              <span>·</span>
              <span>
                {hi ? "हर 10 सेकंड में स्वतः अपडेट" : "Auto-refreshes every 10s"}
              </span>
            </p>
          </div>
        </section>

        {/* Component Health Cards */}
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-DEFAULT dark:text-muted-dark px-1">
            {hi ? "कोर इन्फ्रास्ट्रक्चर घटक" : "Core Infrastructure Components"}
          </h2>

          <div className="grid gap-3.5">
            {services.map((svc) => {
              const Icon = svc.icon;
              const StateIcon =
                svc.state === "ok"
                  ? CheckCircle2
                  : svc.state === "degraded"
                    ? AlertTriangle
                    : svc.state === "down"
                      ? XCircle
                      : Activity;
              return (
                <div
                  key={svc.name}
                  className="rounded-xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary flex items-center justify-center flex-shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-sm sm:text-base text-[var(--color-text)]">
                          {svc.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badgeTone(svc.state)}`}
                        >
                          <StateIcon className="w-3 h-3" />
                          {svc.badge}
                        </span>
                      </div>
                      <p className="text-xs text-muted-DEFAULT dark:text-muted-dark mt-0.5">
                        {svc.role}
                      </p>
                      <p className="text-xs text-[var(--color-text)]/80 mt-1.5 font-medium">
                        {svc.detail}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1.5 flex-shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border-DEFAULT dark:border-border-dark">
                    <SignalBars state={svc.state} />
                    <span className="text-[11px] text-muted-DEFAULT dark:text-muted-dark">
                      {hi ? "लाइव प्रोब" : "Live probe"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Observability & Resilience Footnote */}
        <section className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-kridha-primary flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {hi
                  ? "OpenTelemetry + Prometheus OTLP ऑब्ज़र्वेबिलिटी"
                  : "OpenTelemetry + Prometheus OTLP Observability"}
              </p>
              <p className="text-xs text-muted-DEFAULT dark:text-muted-dark mt-0.5">
                {hi
                  ? "यदि PostgreSQL और Redis दोनों बंद हों तो /api/health स्वतः HTTP 503 देता है।"
                  : "Endpoint returns HTTP 503 on total outage and pushes delta OTLP metrics non-blockingly via Next.js after()."}
              </p>
            </div>
          </div>
          <Link
            href="/engineering"
            className="text-xs font-semibold text-kridha-primary hover:underline flex-shrink-0"
          >
            {hi ? "आर्किटेक्चर पढ़ें →" : "Read Architecture →"}
          </Link>
        </section>
      </main>

      <Footer />
    </div>
  );
}
