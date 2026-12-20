/**
 * TanStack Query hook for listing buyer/seller SubOrders from `GET /api/orders`.
 * Unwraps the `{ success, data, meta }` envelope and polls active non-terminal orders.
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { SubOrder } from "@/types/dashboard";

// Filter parameters accepted by `useOrders`.
interface UseOrdersProps {
  status?: string;
  page?: number;
  limit?: number;
}

// Pagination metadata returned by `GET /api/orders`.
interface OrdersMeta {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export function useOrders({
  status,
  page = 1,
  limit = 20,
}: UseOrdersProps = {}) {
  const {
    data,
    isLoading: loading,
    error,
    refetch,
  } = useQuery<{ subOrders: SubOrder[]; meta: OrdersMeta | null }>({
    queryKey: ["orders", status, page, limit],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.append("status", status);
      params.append("page", String(page));
      params.append("limit", String(limit));

      const res = await api.get<{
        success: true;
        data: SubOrder[];
        meta?: OrdersMeta;
      }>(`/orders?${params}`);

      return {
        subOrders: Array.isArray(res.data.data) ? res.data.data : [],
        meta: res.data.meta ?? null,
      };
    },
    refetchInterval: (query) => {
      const list = query.state.data?.subOrders ?? [];
      const hasActive = list.some(
        (order) =>
          order.status === "PENDING" ||
          order.status === "CONFIRMED" ||
          order.status === "AWAITING_PAYMENT",
      );
      return hasActive ? 30_000 : false;
    },
  });

  return {
    subOrders: data?.subOrders ?? [],
    loading,
    error,
    meta: data?.meta ?? null,
    refetch,
  };
}
