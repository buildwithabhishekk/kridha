/**
 * Client-side authentication & seller-role guard for protected buyer/seller layouts.
 *
 * Behavior:
 * - Waits while `loading` OR while an unauthenticated cache entry is actively revalidating
 *   (`!isLoggedIn && isFetching`), preventing post-login/signup bounce redirects.
 * - Redirects confirmed unauthenticated visitors to `/login?redirect=<encodedPath>`.
 * - Redirects non-sellers visiting `requireSeller` pages back to `/profile/dashboard`.
 */

"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

interface AuthGuardProps {
  children: React.ReactNode;
  requireSeller?: boolean;
}

export function AuthGuard({ children, requireSeller }: AuthGuardProps) {
  const { isLoggedIn, isSeller, loading, isFetching } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const checking = loading || (!isLoggedIn && isFetching);

  useEffect(() => {
    if (checking) return;

    if (!isLoggedIn) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
      return;
    }

    if (requireSeller && !isSeller) {
      router.replace("/profile/dashboard");
    }
  }, [checking, isLoggedIn, isSeller, requireSeller, router, pathname]);

  if (checking || !isLoggedIn || (requireSeller && !isSeller)) {
    return null;
  }

  return <>{children}</>;
}
