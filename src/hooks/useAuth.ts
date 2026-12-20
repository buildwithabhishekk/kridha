/**
 * Single source of truth for buyer/seller authentication state on the client.
 *
 * Design invariants:
 * - Uses one canonical TanStack Query key (`AUTH_QUERY_KEY = ["auth", "me"]`) shared across
 *   `Navbar`, `AuthGuard`, `RoleGuard`, `AuthPage`, and `LogoutButton`.
 * - Fetches via `api` (Axios) so expired 15m access cookies automatically refresh once via
 *   the single-flight interceptor before settling as `null` (logged out).
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { User } from "@/types/dashboard";

export const AUTH_QUERY_KEY = ["auth", "me"] as const;

/**
 * Returns the authenticated `User` profile, role flags, and resolution loading state.
 */
export function useAuth() {
  const {
    data: user,
    isPending,
    refetch,
  } = useQuery<User | null>({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      try {
        const res = await api.get<{ success: true; data: User }>("/users/me");
        return res.data.data;
      } catch (err) {
        const e = err as { response?: { status?: number } };
        if (e.response?.status === 401 || e.response?.status === 404) {
          return null;
        }
        throw err;
      }
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
  });

  const isResolved = user !== undefined;
  const isLoggedIn = user !== null && isResolved;
  const isSeller = user?.roles?.includes("SELLER") ?? false;
  const isAdmin = user?.roles?.includes("ADMIN") ?? false;

  return {
    user: user ?? null,
    isLoggedIn,
    isSeller,
    isAdmin,
    loading: isPending || !isResolved,
    refetch,
  };
}
