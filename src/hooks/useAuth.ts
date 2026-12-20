/**
 * Single source of truth for buyer/seller authentication state on the client.
 *
 * Design invariants:
 * - Uses `GET /api/auth/me` so anonymous visitors never trigger 401s or `/api/auth/refresh`.
 * - If the 15m access cookie expired while `kridha_refresh` is still valid (`canRefresh: true`),
 *   rotates tokens once via `refreshClient` and fetches the hydrated `User` profile.
 * - Exposes `isFetching` so `AuthGuard` never redirects prematurely while a post-login/signup
 *   revalidation is still in flight.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { api, refreshClient } from "@/lib/api";
import type { User } from "@/types/dashboard";

export const AUTH_QUERY_KEY = ["auth", "me"] as const;

interface AuthMeResponse {
  success: true;
  data: User | null;
  canRefresh?: boolean;
}

/**
 * Fetches the active authenticated `User`, performing a single silent refresh only when
 * the server confirms a `kridha_refresh` cookie is present.
 */
export async function fetchCurrentUser(): Promise<User | null> {
  try {
    const res = await api.get<AuthMeResponse>("/auth/me");
    if (res.data.data) return res.data.data;

    if (res.data.canRefresh) {
      try {
        await refreshClient.post("/auth/refresh");
        const retry = await api.get<AuthMeResponse>("/auth/me");
        return retry.data.data ?? null;
      } catch {
        return null;
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Returns the authenticated `User` profile, role flags, and query resolution states.
 */
export function useAuth() {
  const {
    data: user,
    isPending,
    isFetching,
    refetch,
  } = useQuery<User | null>({
    queryKey: AUTH_QUERY_KEY,
    queryFn: fetchCurrentUser,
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
    isFetching,
    refetch,
  };
}
