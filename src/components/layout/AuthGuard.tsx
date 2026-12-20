/**
 * Client-side authentication & seller-role guard for protected buyer/seller layouts.
 *
 * Behavior:
 * - Waits until `useAuth()` resolves (including silent Axios refresh if access JWT expired).
 * - Redirects unauthenticated visitors to `/login?redirect=<encodedPath>`.
 * - Redirects non-sellers visiting `requireSeller` pages back to `/profile/dashboard`.
 */

"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

// Props accepted by `AuthGuard`.
interface AuthGuardProps {
  children: React.ReactNode;
  requireSeller?: boolean;
}

/**
 * Protects wrapped routes and ensures unauthenticated/unauthorized content never flashes.
 */
export function AuthGuard({ children, requireSeller }: AuthGuardProps) {
  const { isLoggedIn, isSeller, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;

    if (!isLoggedIn) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
      return;
    }

    if (requireSeller && !isSeller) {
      router.replace("/profile/dashboard");
    }
  }, [isLoggedIn, isSeller, loading, requireSeller, router, pathname]);

  if (loading || !isLoggedIn || (requireSeller && !isSeller)) {
    return null;
  }

  return <>{children}</>;
}
