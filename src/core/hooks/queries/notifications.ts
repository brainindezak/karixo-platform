// ─── KARIXO NOTIFICATION QUERIES (P6) ──────────────────────────────────────
// TanStack hooks for the notifications page. The Navbar bell keeps using
// notificationService (polling + P1 realtime) — this layer only powers the
// notifications page list. Read-state updates are optimistic UI-only and roll
// back on failure (allowed by the P6 plan: favorites/offers/read-state).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { apiQueryFn, apiMutate } from "./apiQuery";

export interface Notification {
  id: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export function useNotificationsQuery() {
  return useQuery({
    queryKey: queryKeys.notifications.all,
    queryFn: () => apiQueryFn<Notification[]>("/api/notifications"),
  });
}

function applyReadState(list: Notification[], id: string | null): Notification[] {
  return list.map((n) => (id === null || n.id === id ? { ...n, isRead: true } : n));
}

/** Mark one notification read — optimistic, rolled back on failure. */
export function useMarkNotificationReadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiMutate(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" }),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications.all });
      const key = queryKeys.notifications.all;
      const previous = queryClient.getQueryData<Notification[]>(key) ?? [];
      queryClient.setQueryData(key, applyReadState(previous, id));
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context) queryClient.setQueryData(queryKeys.notifications.all, context.previous);
    },
  });
}

/** Mark all notifications read — optimistic, rolled back on failure. */
export function useMarkAllNotificationsReadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiMutate("/api/notifications/read-all", { method: "PATCH" }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications.all });
      const key = queryKeys.notifications.all;
      const previous = queryClient.getQueryData<Notification[]>(key) ?? [];
      queryClient.setQueryData(key, applyReadState(previous, null));
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context) queryClient.setQueryData(queryKeys.notifications.all, context.previous);
    },
  });
}
