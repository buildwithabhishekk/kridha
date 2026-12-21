/**
 * Client-side authentication & seller-role guard for protected buyer/seller layouts.
 *
 * Behavior:
 * - Waits while `loading` OR while an unauthenticated cache entry is actively revalidating
 *   (`!isLoggedIn && isFetching`), preventing post-login/signup bounce redirects.
 * - When `requireSeller` is true and cached `roles` do not yet include `SELLER` (e.g., right
 *   after completing `/seller-registration`), performs one fresh `/api/auth/me` verification
 *   via TanStack Query before redirecting — zero `setState` in `useEffect` and zero bounce.
 */

"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AUTH_QUERY_KEY, fetchCurrentUser, useAuth } from "@/hooks/useAuth";

interface AuthGuardProps {
  children: React.ReactNode;
  requireSeller?: boolean;
}

export function AuthGuard({ children, requireSeller }: AuthGuardProps) {
  const { isLoggedIn, isSeller, loading, isFetching } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();

  const needsSellerVerify = Boolean(
    requireSeller && !loading && isLoggedIn && !isSeller,
  );

  const { isPending: verifyingSeller } = useQuery({
    queryKey: ["auth", "seller-verify", pathname],
    queryFn: async () => {
      const freshUser = await fetchCurrentUser();
      qc.setQueryData(AUTH_QUERY_KEY, freshUser);
      return freshUser;
    },
    enabled: needsSellerVerify,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  const checking =
    loading ||
    (!isLoggedIn && isFetching) ||
    (needsSellerVerify && verifyingSeller);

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
