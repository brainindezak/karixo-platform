// ─── KARIXO CHAT QUERIES (P6) ──────────────────────────────────────────────
// TanStack hooks for the messaging UI. REST + DB remain the system of record;
// the P1 realtime transport pushes `message:new` events that simply invalidate
// these same keys (the page refetches — no double source of truth).
//
// The send mutation is optimistic but UI-only (a message is not money): the
// optimistic row is appended to the messages cache instantly, rolled back on
// failure, and replaced by the server truth on success (invalidate → refetch
// dedupes the temporary row). The pure helpers below are unit-tested in
// src/tests/query-keys.test.ts.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { apiQueryFn, apiMutate } from "./apiQuery";

export interface Conversation {
  id: string;
  participantIds: string[];
  participantName: string;
  participantRole: string;
  participantAvatar: string | null;
  counterpartUserId: string | null;
  counterpartProfileId: string | null;
  contactUnlocked: boolean;
  counterpartPhone: string | null;
  isBlocked: boolean;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  relatedRequestId?: string | null;
  relatedRequestTitle?: string | null;
  relatedRequestStatus?: string | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  content: string;
  attachmentUrl?: string | null;
  attachmentType?: string | null;
  createdAt: string;
  isRead: boolean;
}

export function useConversationsQuery() {
  return useQuery({
    queryKey: queryKeys.conversations.all,
    queryFn: () => apiQueryFn<Conversation[]>("/api/chat/conversations"),
  });
}

export function useMessagesQuery(conversationId: string | null) {
  return useQuery({
    queryKey: queryKeys.conversations.messages(conversationId ?? ""),
    queryFn: () =>
      apiQueryFn<ChatMessage[]>(
        `/api/chat/messages?conversationId=${encodeURIComponent(conversationId ?? "")}`
      ),
    enabled: !!conversationId,
    // Keep the previous thread visible while switching conversations.
    placeholderData: keepPreviousData,
  });
}

// ── Pure optimistic helpers (unit-tested) ──────────────────────────────────

export function buildOptimisticMessage(
  input: { conversationId: string; content: string; attachment?: { url: string; type: string } },
  senderId: string | null
): ChatMessage {
  return {
    id: `tmp_${Date.now()}`,
    senderId: senderId || "unknown",
    content: input.content,
    attachmentUrl: input.attachment?.url ?? null,
    attachmentType: input.attachment?.type ?? null,
    createdAt: new Date().toISOString(),
    isRead: false,
  };
}

export function appendOptimisticMessage(list: ChatMessage[], message: ChatMessage): ChatMessage[] {
  return [...list, message];
}

export function removeOptimisticMessage(list: ChatMessage[], tmpId: string): ChatMessage[] {
  return list.filter((m) => m.id !== tmpId);
}

// ── Send mutation (optimistic append + rollback + invalidate) ──────────────

export interface SendMessageInput {
  conversationId: string;
  content: string;
  attachment?: { url: string; type: string };
}

export interface SendMessageResult {
  id: string;
  createdAt: string;
}

export function useSendMessageMutation(currentUserId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SendMessageInput): Promise<SendMessageResult> => {
      const envelope = await apiMutate<SendMessageResult>("/api/chat/messages", {
        method: "POST",
        body: {
          conversationId: input.conversationId,
          content: input.content,
          ...(input.attachment
            ? {
                attachmentUrl: input.attachment.url,
                attachmentType: input.attachment.type,
              }
            : {}),
        },
      });
      return envelope.data ?? { id: `msg_${Date.now()}`, createdAt: new Date().toISOString() };
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: queryKeys.conversations.messages(input.conversationId),
      });
      const key = queryKeys.conversations.messages(input.conversationId);
      const previous =
        queryClient.getQueryData<ChatMessage[]>(key) ?? [];
      const optimistic = buildOptimisticMessage(input, currentUserId);
      queryClient.setQueryData(key, appendOptimisticMessage(previous, optimistic));
      return { previous };
    },
    onError: (_err, input, context) => {
      if (context) {
        queryClient.setQueryData(
          queryKeys.conversations.messages(input.conversationId),
          context.previous
        );
      }
    },
    onSettled: (_data, _error, input) => {
      // Server truth wins: refetch the thread + the conversation list.
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversations.messages(input.conversationId),
      });
    },
  });
}
