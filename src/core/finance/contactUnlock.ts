// ─── KARIXO CONTACT UNLOCK ─────────────────────────────────────────────────
// Payment alone is not a universal unlock. Unlock is the product of:
//   valid contract + payment state + service payment policy + auth.
// Professional profile fields stay public; direct contact (phone) is gated.

import type { ContactUnlockRule, PaymentPolicy } from "./paymentPolicy";
import { DEFAULT_PAYMENT_POLICY } from "./paymentPolicy";

/** Statuses that historically meant "paid / in execution". */
export const PAID_UNLOCK_STATUSES = [
  "payment_confirmed",
  "contact_unlocked",
  "service_started",
  "service_completed",
  "customer_confirmed",
  "waiting_settlement",
  "settled",
] as const;

const AFTER_CONTRACT_STATUSES = [
  "specialist_selected",
  "waiting_payment",
  ...PAID_UNLOCK_STATUSES,
] as const;

export function isContactUnlocked(input: {
  requestStatus: string | null | undefined;
  contactUnlockRule?: ContactUnlockRule;
  paymentSucceeded?: boolean;
  policy?: PaymentPolicy;
  /**
   * v2_direct contracts snapshot the legacy stored policy (on_payment), but
   * in the direct model acceptance itself unlocks contact — there is no
   * Karixo payment to wait for. Mirrors the request-transition
   * unlock_contact gate, which already special-cases v2_direct.
   */
  workflowVersion?: string | null;
}): boolean {
  const status = input.requestStatus ?? "";
  if (!status || status === "cancelled") return false;

  const rule =
    input.workflowVersion === "v2_direct"
      ? "on_contract"
      : (input.contactUnlockRule ??
        input.policy?.contactUnlockRule ??
        DEFAULT_PAYMENT_POLICY.contactUnlockRule);

  switch (rule) {
    case "never":
      return false;
    case "on_contract":
      return (AFTER_CONTRACT_STATUSES as readonly string[]).includes(status);
    case "on_first_milestone":
    case "on_payment":
    default:
      return (
        (PAID_UNLOCK_STATUSES as readonly string[]).includes(status) ||
        Boolean(input.paymentSucceeded && (AFTER_CONTRACT_STATUSES as readonly string[]).includes(status))
      );
  }
}

export function canStartWorkWithoutPayment(policy: PaymentPolicy): boolean {
  return policy.paymentMode === "post_completion";
}
