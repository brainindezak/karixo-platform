// ─── KARIXO ADMIN AUDIT LOGGING ───────────────────────────────────────────
// Every sensitive admin/staff action is recorded. Append-only; non-fatal
// when logging fails so the originating operation is never blocked.

import { db } from "@/db";
import { adminActivityLogs } from "@/db/schema";
import { extractIp } from "@/core/utils/userAgent";

export async function logAdminAction(input: {
  actorId: string;
  actorName?: string;
  roleName?: string;
  action: string;
  module: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  result?: "success" | "failed";
}): Promise<void> {
  try {
    await db.insert(adminActivityLogs).values({
      systemUserId: input.actorId,
      userName: input.actorName ?? input.actorId,
      roleName: input.roleName ?? "",
      action: input.action,
      module: input.module,
      entityType: input.entityType ?? "",
      entityId: input.entityId ?? null,
      ipAddress: input.ip,
      details: input.metadata ?? {},
      result: "success",
    });
  } catch {
    // Audit logging must never break the originating operation.
  }
}

/** Extracts a client IP from the request when available (spoof-resistant). */
export function clientIp(req: Request): string | undefined {
  const ip = extractIp(req.headers);
  return ip === "نامشخص" ? undefined : ip;
}
