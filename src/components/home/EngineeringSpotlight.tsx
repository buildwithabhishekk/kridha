"use client";

import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  Database,
  Lock,
  Activity,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { useLangStore } from "@/stores/langStore";

export function EngineeringSpotlight() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const pillars = [
    {
      icon: Database,
      title: hi ? "PostGIS लोकेशन खोज" : "PostGIS Spatial Search",
      desc: hi
        ? "GiST इंडेक्स के साथ 1–50 किमी के भीतर सटीक दूरी व तेज़ खोज"
        : "GiST-indexed WGS-84 radius discovery & pg_trgm bilingual search",
    },
    {
      icon: Lock,
      title: hi ? "डेडलॉक-मुक्त स्टॉक लॉक" : "Deadlock-Free FOR UPDATE",
      desc: hi
        ? "सही ऑर्डर में स्टॉक लॉकिंग से ओवरसेलिंग और स्टॉक त्रुटि की शून्य संभावना"
        : "Sorted row locks eliminate oversells & concurrent checkout deadlocks",
    },
    {
      icon: ShieldCheck,
      title: hi
        ? "सर्वर-वेरिफाइड पेमेंट और सुरक्षा"
        : "Server-Verified Payments & AES-256",
      desc: hi
        ? "Razorpay HMAC जांच, idempotent वेबहुक व एन्क्रिप्टेड बैंक/KYC डेटा"
        : "Razorpay HMAC + webhook P2002 deduplication & AES-256-GCM KYC encryption",
    },
    {
      icon: Activity,
      title: hi ? "OpenTelemetry व Prometheus" : "OpenTelemetry + Prometheus",
      desc: hi
        ? "Vercel Serverless के लिए OTLP डेल्टा मेट्रिक्स और ट्रेस-लिंक्ड लॉग्स"
        : "Serverless OTLP delta metrics push in after() + trace-correlated Pino logs",
    },
  ];

  return (
    <section className="bg-background-subtle dark:bg-surface-dark border-y border-border-DEFAULT dark:border-border-dark py-12 sm:py-14">
      <div className="max-w-page mx-auto px-page-x md:px-page-x-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 lg:gap-8 mb-8">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-kridha-secondary dark:bg-kridha-primary/15 border border-kridha-primary/30 text-kridha-primary text-xs font-semibold tracking-wide uppercase mb-3">
              <Cpu className="w-3.5 h-3.5" />
              {hi
                ? "CTO, फाउंडर और इंजीनियरिंग समीक्षकों के लिए"
                : "For CTOs, Startup Founders & Engineering Reviewers"}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-text)] mb-2">
              {hi
                ? "इंजीनियरिंग गहराई और सिस्टम आर्किटेक्चर देखें"
                : "Built Like a Production System — Inspect the Architecture"}
            </h2>
            <p className="text-sm sm:text-base text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
              {hi
                ? "जानें कि कैसे Kridha 56 API रूट्स, PostGIS, एटॉमिक सेशन रोटेशन और दो-चरण पेमेंट को बिना किसी त्रुटि के संभालता है।"
                : "Explore how Kridha enforces transactional stock invariants, two-phase Razorpay settlement, AES-256-GCM encryption, and serverless OpenTelemetry observability across 56 API routes."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            <Link
              href="/engineering"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-kridha-primary hover:bg-kridha-primary-hover text-white text-sm font-semibold transition-colors shadow-btn-primary"
            >
              {hi ? "इंजीनियरिंग पेज देखें" : "Explore Engineering"}
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/health"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--color-surface)] dark:bg-background-dark border border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary text-[var(--color-text)] hover:text-kridha-primary text-sm font-semibold transition-colors"
            >
              {hi ? "लाइव सिस्टम स्टेटस" : "System Health"}
            </Link>
            <a
              href="https://github.com/buildwithabhishekk/kridha"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--color-surface)] dark:bg-background-dark border border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary text-muted-DEFAULT dark:text-muted-dark hover:text-[var(--color-text)] text-sm font-medium transition-colors"
            >
              GitHub
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {pillars.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.title}
                className="rounded-xl bg-[var(--color-surface)] dark:bg-background-dark border border-border-DEFAULT dark:border-border-dark p-4 hover:border-kridha-primary/50 transition-colors shadow-xs"
              >
                <div className="w-8 h-8 rounded-lg bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary flex items-center justify-center mb-3">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[var(--color-text)] mb-1">
                  {p.title}
                </h3>
                <p className="text-xs text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                  {p.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
