"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Shield, UserPlus, AlertCircle, CheckCircle2, Lock } from "lucide-react";
import { useAdminMe } from "@/hooks/useAdminSellers";
import { AdminNavbar } from "@/components/admin/AdminNavbar";
import type { AdminUser } from "@/types/admin";

interface AdminRow {
  id: string;
  email: string;
  name: string;
  role: "REVIEWER" | "SUPER_ADMIN";
  isActive?: boolean;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
}

const FALLBACK_ADMIN: AdminUser = { id: "", name: "Admin", role: "REVIEWER" };

export default function AdminTeamPage() {
  const { data: admin = FALLBACK_ADMIN } = useAdminMe();
  const qc = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"REVIEWER" | "SUPER_ADMIN">("REVIEWER");
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [formOk, setFormOk] = useState<string | null>(null);

  const { data, dataUpdatedAt, isLoading, error } = useQuery<{
    admins: AdminRow[];
    forbidden?: boolean;
  }>({
    queryKey: ["admin-team"],
    queryFn: async () => {
      const res = await fetch("/api/admin/admins", { credentials: "include" });
      if (res.status === 403) return { admins: [], forbidden: true };
      if (!res.ok) throw new Error(`Failed to fetch admins (${res.status})`);
      const json = (await res.json()) as { data?: { admins?: AdminRow[] } };
      return { admins: json.data?.admins ?? [], forbidden: false };
    },
    staleTime: 30_000,
    retry: false,
  });

  const admins = data?.admins ?? [];
  const isForbidden = data?.forbidden === true;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    setFormOk(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const json = (await res.json().catch(() => null)) as {
        message?: string;
      } | null;
      if (!res.ok) {
        setFormErr(json?.message ?? "Could not create admin account.");
        return;
      }
      setFormOk(`Created ${role} account for ${email}.`);
      setName("");
      setEmail("");
      setPassword("");
      setRole("REVIEWER");
      setShowForm(false);
      await qc.invalidateQueries({ queryKey: ["admin-team"] });
    } catch {
      setFormErr("Network error while creating admin.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <AdminNavbar admin={admin} />

      <main className="max-w-7xl mx-auto px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-kridha-primary font-semibold uppercase tracking-wider mb-1">
              <Shield className="w-3.5 h-3.5" />
              Access Control
            </div>
            <h1 className="text-2xl font-bold text-white">Admin Team</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              Manage platform KYC reviewers and super administrators.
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
              href="/admin/audit"
              className="px-3 py-1.5 rounded-lg border border-gray-800 text-xs font-medium text-gray-300 hover:border-kridha-primary hover:text-white transition-colors"
            >
              Audit Log
            </Link>
            {!isForbidden && (
              <button
                type="button"
                onClick={() => {
                  setShowForm((s) => !s);
                  setFormErr(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-kridha-primary hover:bg-kridha-primary-hover text-white text-xs font-semibold transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {showForm ? "Cancel" : "Add Admin"}
              </button>
            )}
          </div>
        </div>

        {isForbidden && (
          <div className="rounded-xl border border-amber-800 bg-amber-950/30 p-4 flex items-start gap-3 text-sm text-amber-200">
            <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Super Admin Access Required</p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                Only SUPER_ADMIN accounts can view or create admin users.
              </p>
            </div>
          </div>
        )}

        {formOk && (
          <div className="rounded-xl border border-emerald-800 bg-emerald-950/30 px-4 py-3 flex items-center gap-2 text-sm text-emerald-300">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            {formOk}
          </div>
        )}

        {showForm && !isForbidden && (
          <form
            onSubmit={handleCreate}
            className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-white">
              Create Admin Account
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-400 block mb-1">
                  Full Name *
                </label>
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="KYC Reviewer Name"
                  className="w-full px-3 py-2 rounded-lg bg-gray-950 border border-gray-800 text-sm text-white outline-none focus:border-kridha-primary"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">
                  Work Email *
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reviewer@kridha.in"
                  className="w-full px-3 py-2 rounded-lg bg-gray-950 border border-gray-800 text-sm text-white outline-none focus:border-kridha-primary"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">
                  Password (min 12 chars) *
                </label>
                <input
                  required
                  type="password"
                  minLength={12}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 12 characters"
                  className="w-full px-3 py-2 rounded-lg bg-gray-950 border border-gray-800 text-sm text-white outline-none focus:border-kridha-primary"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">
                  Role *
                </label>
                <select
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as "REVIEWER" | "SUPER_ADMIN")
                  }
                  className="w-full px-3 py-2 rounded-lg bg-gray-950 border border-gray-800 text-sm text-white outline-none focus:border-kridha-primary"
                >
                  <option value="REVIEWER">
                    REVIEWER (Masked KYC, Verify/Reject)
                  </option>
                  <option value="SUPER_ADMIN">
                    SUPER_ADMIN (Full Access, Suspend, Audit)
                  </option>
                </select>
              </div>
            </div>

            {formErr && (
              <p className="text-xs text-red-400 font-medium">{formErr}</p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-lg border border-gray-700 text-xs font-semibold text-gray-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-kridha-primary hover:bg-kridha-primary-hover text-white text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? "Creating..." : "Create Admin"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="bg-red-950/40 border border-red-800 rounded-xl px-4 py-3 text-red-300 text-sm">
            Failed to load admin accounts.
          </div>
        )}

        {!isForbidden && (
          <div className="bg-gray-900 border border-gray-800 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-800/60 border-b border-gray-800">
                <tr>
                  {["Admin", "Role", "Status", "Created"].map((h) => (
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
                  [...Array(4)].map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      {[...Array(4)].map((_, j) => (
                        <td key={j} className="px-4 py-3.5">
                          <div className="h-4 bg-gray-800 rounded w-32" />
                        </td>
                      ))}
                    </tr>
                  ))}

                {!isLoading &&
                  admins.map((a) => {
                    const locked =
                      Boolean(a.lockedUntil) &&
                      new Date(a.lockedUntil!).getTime() > dataUpdatedAt;
                    return (
                      <tr key={a.id} className="hover:bg-gray-800/30">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-white">{a.name}</p>
                          <p className="text-xs text-gray-400">{a.email}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              a.role === "SUPER_ADMIN"
                                ? "bg-purple-950/60 text-purple-300 border-purple-800"
                                : "bg-blue-950/60 text-blue-300 border-blue-800"
                            }`}
                          >
                            {a.role}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          {locked ? (
                            <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                              <Lock className="w-3.5 h-3.5" />
                              Locked
                            </span>
                          ) : (
                            <span className="text-emerald-400 font-medium">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-gray-400">
                          {new Date(a.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
