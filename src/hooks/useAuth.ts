/**
 * Single source of truth for buyer/seller authentication state on the client.
 *
 * Design invariants:
 * - Uses one canonical TanStack Query key (`AUTH_QUERY_KEY = ["auth", "me"]`) shared across
 *   `Navbar`, `HeroSection`, `AuthGuard`, `RoleGuard`, `AuthPage`, and `LogoutButton`.
 * - `loading` is bound strictly to `isPending` so any error/timeout still resolves cleanly
 *   (`loading: false`, `isLoggedIn: false`) instead of hiding UI controls indefinitely.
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
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
  });

  const isLoggedIn = Boolean(user);
  const isSeller = user?.roles?.includes("SELLER") ?? false;
  const isAdmin = user?.roles?.includes("ADMIN") ?? false;

  return {
    user: user ?? null,
    isLoggedIn,
    isSeller,
    isAdmin,
    loading: isPending,
    refetch,
  };
}
