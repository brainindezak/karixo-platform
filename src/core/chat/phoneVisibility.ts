// ─── CHAT PHONE VISIBILITY ──────────────────────────────────────────────────
// A raw phone number is the owner's data. It may be serialized to the chat
// counterpart ONLY when the owner explicitly enabled it:
//   1. per-conversation override (conversations.*_show_phone) when set, else
//   2. the global default (users.show_phone_in_chat, default OFF).
// The contract contact-unlock rule is an additional, independent gate applied
// by the serializers — visibility alone never reveals a number, and unlock
// alone never reveals a number whose owner kept it hidden.

export function effectivePhoneVisible(input: {
  /** users.show_phone_in_chat — the owner's global default (OFF by default). */
  globalDefault: boolean | null | undefined;
  /** conversations.customer_show_phone / specialist_show_phone (NULL = inherit). */
  conversationOverride: boolean | null | undefined;
}): boolean {
  if (input.conversationOverride !== null && input.conversationOverride !== undefined) {
    return input.conversationOverride === true;
  }
  return input.globalDefault === true;
}
