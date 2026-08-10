// ─── KARIXO USER ACTIVITY SERVICE (server-side) ────────────────────────────
// Append-only audit trail of important user actions. Foundation for activity
// feeds and admin audit; non-fatal when logging fails.

import { db } from "@/db";
import { userActivityLogs } from "@/db/schema";

export async function logActivity(input: {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(userActivityLogs).values({
      userId: input.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? {},
    });
  } catch {
    // Activity logging must never break the originating operation.
  }
}
