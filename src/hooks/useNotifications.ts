/**
 * TanStack Query hook for buyer/seller notifications with optimistic mark-read updates.
 * Unwraps the standard `{ success, data, unreadCount, meta }` API envelope accurately.
 */

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Notification } from "@/types/dashboard";

// Shape returned by GET /api/notifications.
interface NotificationsPayload {
  notifications: Notification[];
  unreadCount: number;
}

export function useNotifications() {
  const queryClient = useQueryClient();

  const {
    data,
    isLoading: loading,
    refetch,
  } = useQuery<NotificationsPayload>({
    queryKey: ["notifications"],
    queryFn: async () => {
      const res = await api.get<{
        success: true;
        data: Notification[];
        unreadCount?: number;
      }>("/notifications?limit=20");
      const list = Array.isArray(res.data.data) ? res.data.data : [];
      const unreadCount =
        typeof res.data.unreadCount === "number"
          ? res.data.unreadCount
          : list.filter((n) => !n.read).length;
      return { notifications: list, unreadCount };
    },
    refetchInterval: 60_000,
  });

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/notifications/${id}`);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["notifications"] });
      const previous = queryClient.getQueryData<NotificationsPayload>([
        "notifications",
      ]);
      if (previous) {
        const nextList = previous.notifications.map((n) =>
          n.id === id ? { ...n, read: true } : n,
        );
        queryClient.setQueryData<NotificationsPayload>(["notifications"], {
          notifications: nextList,
          unreadCount: nextList.filter((n) => !n.read).length,
        });
      }
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["notifications"], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      await api.patch("/notifications/read-all");
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["notifications"] });
      const previous = queryClient.getQueryData<NotificationsPayload>([
        "notifications",
      ]);
      if (previous) {
        queryClient.setQueryData<NotificationsPayload>(["notifications"], {
          notifications: previous.notifications.map((n) => ({
            ...n,
            read: true,
          })),
          unreadCount: 0,
        });
      }
      return { previous };
    },
    onError: (_err, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["notifications"], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  return {
    notifications,
    unreadCount,
    loading,
    markRead: markRead.mutate,
    markAllRead: markAllRead.mutate,
    refetch,
  };
}
