/**
 * Request status transitions with coupled side effects must use their dedicated
 * server workflow. The generic transition route only supports lifecycle actions
 * whose authoritative effects it can persist and audit itself.
 */
const serverOwned = new Set([
  "receive_offer",
  "select_specialist",
  "request_payment",
  "confirm_payment",
  "request_settlement",
  "settle",
  "open_dispute",
  "expire",
]);

export function isServerOwnedRequestAction(action: string): boolean {
  return serverOwned.has(action);
}
