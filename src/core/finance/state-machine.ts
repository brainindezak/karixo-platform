export const PAYMENT_TRANSITIONS = {
  created: ["payment_pending", "cancelled"],
  payment_pending: ["paid", "cancelled"],
  paid: ["partially_refunded", "refunded"],
  partially_refunded: ["refunded"],
  refunded: [],
  cancelled: [],
} as const;

export type PaymentState = keyof typeof PAYMENT_TRANSITIONS;

export function canTransitionPayment(from: PaymentState, to: string): boolean {
  return (PAYMENT_TRANSITIONS[from] as readonly string[]).includes(to);
}

export function assertPaymentTransition(from: PaymentState, to: PaymentState): void {
  if (!canTransitionPayment(from, to)) throw new Error(`ILLEGAL_PAYMENT_TRANSITION:${from}:${to}`);
}
