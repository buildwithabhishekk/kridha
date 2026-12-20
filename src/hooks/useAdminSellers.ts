/**
 * TanStack Query hooks for the Kridha admin panel (`adminApi` + `kridha_admin` cookie).
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/lib/adminApi";
import type {
  AdminUser,
  PaginatedSellers,
  AdminSellerDetail,
  SellerStatus,
  AdminAction,
} from "@/types/admin";

/**
 * Fetches the currently authenticated admin (`id`, `name`, `role`) from `/api/admin/auth/me`.
 */
export function useAdminMe() {
  return useQuery<AdminUser>({
    queryKey: ["admin", "me"],
    queryFn: async () => {
      const res = await adminApi.get<{ success: true; data: { admin: AdminUser } }>(
        "/auth/me",
      );
      return res.data.data.admin;
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * Fetches paginated sellers filtered by optional `SellerStatus`.
 */
export function useAdminSellers(status?: SellerStatus, page = 1) {
  return useQuery<PaginatedSellers>({
    queryKey: ["admin", "sellers", status, page],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      params.set("page", String(page));
      const res = await adminApi.get<{ success: true; data: PaginatedSellers }>(
        `/sellers?${params}`,
      );
      return res.data.data;
    },
    staleTime: 30_000,
  });
}

/**
 * Fetches full detail for one seller (bank/PAN unmasked only for SUPER_ADMIN).
 */
export function useAdminSellerDetail(userId: string) {
  return useQuery<AdminSellerDetail>({
    queryKey: ["admin", "seller", userId],
    queryFn: async () => {
      const res = await adminApi.get<{
        success: true;
        data: { seller: AdminSellerDetail };
      }>(`/sellers/${userId}`);
      return res.data.data.seller;
    },
    staleTime: 0,
  });
}

/**
 * Executes VERIFY / REJECT / SUSPEND mutations and invalidates admin seller caches.
 */
export function useSellerAction(userId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ action, note }: { action: AdminAction; note?: string }) =>
      adminApi.patch(`/sellers/${userId}`, { action, note }),

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "sellers"] });
      qc.invalidateQueries({ queryKey: ["admin", "seller", userId] });
    },
  });
}
