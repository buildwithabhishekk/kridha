/**
 * Lightweight compatibility wrapper delegating to `useAuth()` so Navbar and all other
 * auth consumers share the exact same `AUTH_QUERY_KEY` cache entry with zero cache drift.
 */

"use client";

import { useAuth } from "@/hooks/useAuth";

/**
 * Returns authentication status backed by the canonical `useAuth` query.
 */
export function useLogin() {
  const { user, isLoggedIn, loading, refetch } = useAuth();
  return {
    user: user ? { userId: user.id, roles: user.roles } : null,
    isLoggedIn,
    loading,
    refetch,
  };
}
