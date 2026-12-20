/**
 * Server Component guard for all `/admin/*` pages (except `/admin/login`, which lives
 * outside this route group). Cryptographically verifies `kridha_admin` before rendering.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { verifyAdminToken } from "@/lib/adminJwt";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const store = await cookies();
  const token = store.get("kridha_admin")?.value;

  if (!token) redirect("/admin/login");

  try {
    verifyAdminToken(token);
  } catch {
    redirect("/admin/login");
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 font-sans">
      {children}
    </div>
  );
}
