"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

type HealthStatus = "ok" | "degraded" | "down" | "unknown";

interface HealthState {
  status: HealthStatus;
  db: string;
  redis: string;
}

const fallbackHealth: HealthState = {
  status: "unknown",
  db: "checking",
  redis: "checking",
};

export default function HealthPage() {
  const [health, setHealth] = useState<HealthState>(fallbackHealth);
  const [lastChecked, setLastChecked] = useState("...");

  useEffect(() => {
    const controller = new AbortController();

    const loadHealth = async () => {
      try {
        const res = await fetch("/api/health", { signal: controller.signal });
        const json = await res.json();
        setHealth({
          status: (json.status as HealthStatus) ?? "unknown",
          db: json.db ?? "down",
          redis: json.redis ?? "down",
        });
        setLastChecked(new Date().toLocaleTimeString());
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setHealth({ status: "down", db: "down", redis: "down" });
        setLastChecked(new Date().toLocaleTimeString());
      }
    };

    void loadHealth();
    const interval = window.setInterval(() => {
      void loadHealth();
    }, 10_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, []);

  const badgeColor =
    health.status === "ok"
      ? "bg-emerald-500"
      : health.status === "degraded"
        ? "bg-amber-500"
        : "bg-rose-500";

  const statusLabel =
    health.status === "ok"
      ? "LIVE"
      : health.status === "degraded"
        ? "DEGRADED"
        : health.status === "down"
          ? "DOWN"
          : "...";

  return (
    <div className="bg-gray-950 min-h-screen text-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <div className="flex flex-col items-center gap-6">
          <Image
            src="/images/kridha_logo_nav.png"
            alt="Kridha"
            width={48}
            height={48}
          />
          <div className="flex flex-col items-center space-y-3">
            <div
              className={`w-28 h-28 rounded-full flex items-center justify-center ${badgeColor}`}
            >
              <span className="text-label-lg font-bold text-white">
                {statusLabel}
              </span>
            </div>
            <p className="text-label-sm text-gray-400">
              Auto-refreshing every 10s
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3 w-full">
            <div className="rounded-xl bg-gray-900 border border-gray-800 p-5">
              <div className="flex items-center gap-3">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${health.db === "ok" ? "bg-emerald-500" : "bg-rose-500"}`}
                />
                <div>
                  <div className="font-semibold text-sm">Supabase PostgreSQL</div>
                  <p className="text-xs text-gray-400">
                    {health.db === "ok" ? "Connected" : "Disconnected"}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-gray-900 border border-gray-800 p-5">
              <div className="flex items-center gap-3">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${health.redis === "ok" ? "bg-emerald-500" : "bg-amber-500"}`}
                />
                <div>
                  <div className="font-semibold text-sm">Upstash Redis</div>
                  <p className="text-xs text-gray-400">
                    {health.redis === "ok" ? "Connected" : "Degraded / Fail-open"}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-gray-900 border border-gray-800 p-5">
              <div className="flex items-center gap-3">
                <span className={`w-2.5 h-2.5 rounded-full ${badgeColor}`} />
                <div>
                  <div className="font-semibold text-sm">API Runtime</div>
                  <p className="text-xs text-gray-400 capitalize">
                    {health.status}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="text-center text-gray-400 text-xs">
            Last checked: {lastChecked} · @buildwithabhishekK
          </p>
        </div>
      </div>
    </div>
  );
}
