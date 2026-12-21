"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Shield,
  RefreshCw,
  Search,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { useAdminMe } from "@/hooks/useAdminSellers";
import { AdminNavbar } from "@/components/admin/AdminNavbar";
import type { AdminUser } from "@/types/admin";

interface AuditEntry {
  id: string;
  adminId: string;
  action: string;
  targetType?: string;
  targetId: string;
  note?: string | null;
  createdAt: string;
  admin?: {
    id?: string;
    name: string;
    email?: string;
    role?: string;
  };
}

const FALLBACK_ADMIN: AdminUser = { id: "", name: "Admin", role: "REVIEWER" };

function actionBadgeClass(action: string): string {
  const a = action.toUpperCase();
  if (a.includes("VERIFY"))
    return "bg-emerald-950/60 text-emerald-300 border-emerald-800";
  if (a.includes("REJECT") || a.includes("SUSPEND"))
    return "bg-red-950/60 text-red-300 border-red-800";
  if (a.includes("ADMIN"))
    return "bg-blue-950/60 text-blue-300 border-blue-800";
  return "bg-gray-800 text-gray-300 border-gray-700";
}

export default function AdminAuditLogPage() {
  const { data: admin = FALLBACK_ADMIN } = useAdminMe();
  const [targetIdInput, setTargetIdInput] = useState("");
  const [adminIdInput, setAdminIdInput] = useState("");
  const [appliedTarget, setAppliedTarget] = useState("");
  const [appliedAdmin, setAppliedAdmin] = useState("");

  const { data, isLoading, isFetching, error, refetch } = useQuery<{
    log: AuditEntry[];
    forbidden?: boolean;
  }>({
    queryKey: ["admin-audit", appliedTarget, appliedAdmin],
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (appliedTarget.trim()) sp.set("targetId", appliedTarget.trim());
      if (appliedAdmin.trim()) sp.set("adminId", appliedAdmin.trim());
      const res = await fetch(`/api/admin/audit?${sp}`, {
        credentials: "include",
      });
      if (res.status === 403) {
        return { log: [], forbidden: true };
      }
      if (!res.ok) {
        throw new Error(`Audit fetch failed (${res.status})`);
      }
      const json = (await res.json()) as { data?: { log?: AuditEntry[] } };
      return { log: json.data?.log ?? [], forbidden: false };
    },
    staleTime: 30_000,
    retry: false,
  });

  const logs = data?.log ?? [];
  const isForbidden = data?.forbidden === true;

  function handleFilterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedTarget(targetIdInput);
    setAppliedAdmin(adminIdInput);
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <AdminNavbar admin={admin} />

      <main className="max-w-7xl mx-auto px-4 py-8 space-y-6">
        {/* Sub-navigation bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-kridha-primary font-semibold uppercase tracking-wider mb-1">
              <Shield className="w-3.5 h-3.5" />
              Admin Governance
            </div>
            <h1 className="text-2xl font-bold text-white">Audit Log</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              Immutable trail of seller verifications, suspensions, and admin
              actions.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/admin/sellers"
              className="px-3 py-1.5 rounded-lg border border-gray-800 text-xs font-medium text-gray-300 hover:border-kridha-primary hover:text-white transition-colors"
            >
              Sellers
            </Link>
            <Link
              href="/admin/admins"
              className="px-3 py-1.5 rounded-lg border border-gray-800 text-xs font-medium text-gray-300 hover:border-kridha-primary hover:text-white transition-colors"
            >
              Admin Team
            </Link>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs font-semibold text-gray-200 hover:border-kridha-primary disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Forbidden banner for REVIEWER role */}
        {isForbidden && (
          <div className="rounded-xl border border-amber-800 bg-amber-950/30 p-4 flex items-start gap-3 text-sm text-amber-200">
            <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Super Admin Access Required</p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                Audit logs are restricted to SUPER_ADMIN accounts. You can still
                review pending sellers under{" "}
                <Link
                  href="/admin/sellers"
                  className="underline text-amber-200 font-semibold"
                >
                  Sellers
                </Link>
                .
              </p>
            </div>
          </div>
        )}

        {/* Filters */}
        {!isForbidden && (
          <form
            onSubmit={handleFilterSubmit}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-gray-900 border border-gray-800 rounded-xl p-4"
          >
            <input
              value={targetIdInput}
              onChange={(e) => setTargetIdInput(e.target.value)}
              placeholder="Filter by Seller / Target ID..."
              className="px-3 py-2 rounded-lg bg-gray-950 border border-gray-800 text-sm text-white placeholder:text-gray-500 outline-none focus:border-kridha-primary"
            />
            <input
              value={adminIdInput}
              onChange={(e) => setAdminIdInput(e.target.value)}
              placeholder="Filter by Admin ID..."
              className="px-3 py-2 rounded-lg bg-gray-950 border border-gray-800 text-sm text-white placeholder:text-gray-500 outline-none focus:border-kridha-primary"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-kridha-primary hover:bg-kridha-primary-hover text-white text-sm font-semibold transition-colors"
              >
                <Search className="w-4 h-4" />
                Apply Filter
              </button>
              {(appliedTarget || appliedAdmin) && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetIdInput("");
                    setAdminIdInput("");
                    setAppliedTarget("");
                    setAppliedAdmin("");
                  }}
                  className="px-3 py-2 rounded-lg border border-gray-700 text-xs text-gray-300 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
          </form>
        )}

        {error && (
          <div className="bg-red-950/40 border border-red-800 rounded-xl px-4 py-3 text-red-300 text-sm">
            Failed to load audit log. Please check your session.
          </div>
        )}

        {/* Table */}
        {!isForbidden && (
          <div className="bg-gray-900 border border-gray-800 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-800/60 border-b border-gray-800">
                <tr>
                  {["Time", "Admin", "Action", "Target", "Note"].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left text-xs font-semibold text-gray-400"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {isLoading &&
                  [...Array(6)].map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      {[...Array(5)].map((_, j) => (
                        <td key={j} className="px-4 py-3.5">
                          <div className="h-4 bg-gray-800 rounded w-28" />
                        </td>
                      ))}
                    </tr>
                  ))}

                {!isLoading && logs.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-12 text-center text-gray-500 text-sm"
                    >
                      No audit entries found.
                    </td>
                  </tr>
                )}

                {!isLoading &&
                  logs.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-gray-800/30 transition-colors"
                    >
                      <td className="px-4 py-3.5 text-xs text-gray-400 whitespace-nowrap">
                        {new Date(entry.createdAt).toLocaleString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-white">
                          {entry.admin?.name ?? entry.adminId}
                        </p>
                        {entry.admin?.email && (
                          <p className="text-xs text-gray-500">
                            {entry.admin.email}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${actionBadgeClass(entry.action)}`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-gray-300">
                        {entry.action.includes("SELLER") ||
                        entry.action === "VERIFY" ||
                        entry.action === "REJECT" ||
                        entry.action === "SUSPEND" ? (
                          <Link
                            href={`/admin/sellers/${entry.targetId}`}
                            className="inline-flex items-center gap-1 text-kridha-primary hover:underline"
                          >
                            {entry.targetId}
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        ) : (
                          entry.targetId
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-gray-300 max-w-xs">
                        {entry.note || "—"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
