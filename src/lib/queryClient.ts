/**
 * Factory and default options for TanStack QueryClient tuned for low-bandwidth clients
 * and 60s Redis read-cache TTLs.
 */

import { QueryClient } from "@tanstack/react-query";

/**
 * Creates a fresh `QueryClient` instance with Kridha's shared retry/cache defaults.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
      mutations: { retry: 0 },
    },
  });
}

export const queryClient = createQueryClient();
