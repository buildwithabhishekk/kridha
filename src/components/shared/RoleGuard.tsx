/**
 * Role-based client guard that redirects inside `useEffect` (never during render).
 */

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { Role } from "@/types/dashboard";

// Props accepted by `RoleGuard`.
interface RoleGuardProps {
  children: React.ReactNode;
  role: Role;
  redirectTo?: string;
}

/**
 * Renders children only when the signed-in user holds `role`; otherwise redirects cleanly.
 */
export function RoleGuard({
  children,
  role,
  redirectTo = "/profile/dashboard",
}: RoleGuardProps) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const hasAccess = Boolean(user && user.roles.includes(role));

  useEffect(() => {
    if (!loading && !hasAccess) {
      router.replace(redirectTo);
    }
  }, [loading, hasAccess, router, redirectTo]);

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!hasAccess) return null;

  return <>{children}</>;
}
