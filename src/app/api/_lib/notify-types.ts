// ─── KARIXO NOTIFICATION TYPES ─────────────────────────────────────────────
// Shared notification-type vocabulary (matches the DB enum).

export type NotificationType =
  | "info"
  | "success"
  | "warning"
  | "error"
  | "chat"
  | "payment"
  | "verification"
  | "request"
  | "offer"
  | "system";
