import { sql } from "drizzle-orm";
import { conversations, messages } from "@/db/schema";

export const chatParticipantStateEnabled = () => process.env.CHAT_PARTICIPANT_STATE === "true";

// Read filters MUST remain enabled after any personal data has been written,
// even when operations are paused for a rollback.
export const chatPrivacyFiltersEnabled = () => chatParticipantStateEnabled() || process.env.CHAT_PRIVACY_FILTERS === "true";

export function personalArchiveStatus(userId: string) {
  return chatPrivacyFiltersEnabled() ? sql<boolean>`coalesce((select s.archived from chat_participant_state s
    where s.conversation_id = ${conversations.id} and s.user_id = ${userId}), false)` : sql<boolean>`false`;
}

export const personalConversationJoin = (userId: string) => (archived: boolean) =>
  sql`${personalArchiveStatus(userId)} = ${archived}`;

export function visibleChatMessage(userId: string) {
  if (!chatPrivacyFiltersEnabled()) return undefined;
  return sql`not exists (select 1 from chat_participant_state s where s.user_id = ${userId}
      and s.conversation_id = ${messages.conversationId} and ${messages.createdAt} <= s.hidden_through)
    and not exists (select 1 from chat_hidden_messages h where h.user_id = ${userId} and h.message_id = ${messages.id})`;
}

// Never echo the stored (shared) preview when personal filtering can make it
// refer to a hidden message. A thread with no personal filter retains the fast path.
export function personalEmptyHistory(userId: string) {
  return chatPrivacyFiltersEnabled() ? sql<boolean>`exists (select 1 from chat_participant_state s
      where s.user_id = ${userId} and s.conversation_id = ${conversations.id}
      and s.hidden_through >= ${conversations.lastMessageAt}) OR exists (
        select 1 from messages m join chat_hidden_messages h on h.message_id = m.id
        where h.user_id = ${userId} and m.id = (select m2.id from messages m2 where m2.conversation_id = ${conversations.id}
          order by m2.created_at desc, m2.id desc limit 1)
      )` : sql<boolean>`false`;
}
