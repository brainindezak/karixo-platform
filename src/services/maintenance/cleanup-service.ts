// ─── KARIXO DATA RETENTION / CLEANUP SERVICE ──────────────────────────────
// Batch-based, idempotent cleanup for temporary and expired data.
//
// IMPORTANT:
//   - Financial records (payments, transactions, ledger, escrows) are NEVER
//     deleted by this service. Financial history is immutable.
//   - Audit logs related to financial operations are NEVER deleted.
//   - Only non-financial temporary data is cleaned up.
//
// Call each cleanup function independently. All operations are batch-based
// to avoid database pressure. Every function accepts an optional `limit`
// (rows deleted per call): the bounded form is resumable — the same
// `WHERE` predicate selects the next batch on the following tick — which is
// what keeps a single scheduled tick inside Netlify's 30 s window (P2).

import { lt, and, eq, inArray } from "drizzle-orm";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { db } from "@/db";
import type { MaintenanceConnection } from "@/db/maintenance-connection";
import {
  sessions,
  notifications,
  userActivityLogs,
  adminActivityLogs,
  agentAuditLogs,
} from "@/db/schema";
import { cleanupExpiredOtpChallenges } from "@/services/otp/otp-challenge-service";

// ── Retention Policies ─────────────────────────────────────────────────────

const RETENTION = {
  /** Expired sessions: delete after 7 days past expiry */
  expiredSessions: 7 * 24 * 60 * 60 * 1000,
  /** Read notifications: delete after 90 days */
  readNotifications: 90 * 24 * 60 * 60 * 1000,
  /** User activity logs: delete after 180 days */
  userActivityLogs: 180 * 24 * 60 * 60 * 1000,
  /** Admin activity logs: delete after 365 days (longer for compliance) */
  adminActivityLogs: 365 * 24 * 60 * 60 * 1000,
  /** Agent audit logs: delete after 90 days */
  agentAuditLogs: 90 * 24 * 60 * 60 * 1000,
  /** OTP challenges: delete after 24 hours */
  otpChallenges: 24 * 60 * 60 * 1000,
} as const;

// ── Cleanup Results ────────────────────────────────────────────────────────

export interface CleanupResult {
  table: string;
  deletedCount: number;
  retentionDays: number;
}

function retentionDays(ms: number): number {
  return ms / (24 * 60 * 60 * 1000);
}

// ── Cleanup Functions ──────────────────────────────────────────────────────

/**
 * Removes expired sessions that are past the retention period.
 * Sessions are already expired (expiresAt < now), and we keep them for
 * 7 days for debugging/audit before cleanup.
 */
export async function cleanupExpiredSessions(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.expiredSessions);
  let deletedCount: number;
  if (limit && limit > 0) {
    const rows = await conn.select({ id: sessions.id }).from(sessions).where(lt(sessions.expiresAt, cutoff)).limit(limit);
    if (rows.length === 0) {
      deletedCount = 0;
    } else {
      const result = await conn.delete(sessions).where(and(inArray(sessions.id, rows.map((r) => r.id)), lt(sessions.expiresAt, cutoff)));
      deletedCount = result.rowCount ?? 0;
    }
  } else {
    const result = await conn.delete(sessions).where(lt(sessions.expiresAt, cutoff));
    deletedCount = result.rowCount ?? 0;
  }
  return {
    table: "sessions",
    deletedCount,
    retentionDays: retentionDays(RETENTION.expiredSessions),
  };
}

/**
 * Removes old read notifications.
 * Unread notifications are never deleted — the user should see them.
 */
export async function cleanupOldNotifications(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.readNotifications);
  let deletedCount: number;
  if (limit && limit > 0) {
    const rows = await conn
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.isRead, true), lt(notifications.createdAt, cutoff)))
      .limit(limit);
    if (rows.length === 0) {
      deletedCount = 0;
    } else {
      const result = await conn.delete(notifications).where(and(inArray(notifications.id, rows.map((r) => r.id)), eq(notifications.isRead, true), lt(notifications.createdAt, cutoff)));
      deletedCount = result.rowCount ?? 0;
    }
  } else {
    const result = await conn
      .delete(notifications)
      .where(and(eq(notifications.isRead, true), lt(notifications.createdAt, cutoff)));
    deletedCount = result.rowCount ?? 0;
  }
  return {
    table: "notifications",
    deletedCount,
    retentionDays: retentionDays(RETENTION.readNotifications),
  };
}

/**
 * Removes old user activity logs.
 * These are non-financial activity records (login, profile views, etc.).
 * Financial audit logs (financial_audit_logs) are NEVER deleted.
 */
export async function cleanupOldActivityLogs(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.userActivityLogs);
  let deletedCount: number;
  if (limit && limit > 0) {
    const rows = await conn.select({ id: userActivityLogs.id }).from(userActivityLogs).where(lt(userActivityLogs.createdAt, cutoff)).limit(limit);
    if (rows.length === 0) {
      deletedCount = 0;
    } else {
      const result = await conn.delete(userActivityLogs).where(inArray(userActivityLogs.id, rows.map((r) => r.id)));
      deletedCount = result.rowCount ?? 0;
    }
  } else {
    const result = await conn.delete(userActivityLogs).where(lt(userActivityLogs.createdAt, cutoff));
    deletedCount = result.rowCount ?? 0;
  }
  return {
    table: "user_activity_logs",
    deletedCount,
    retentionDays: retentionDays(RETENTION.userActivityLogs),
  };
}

/**
 * Removes old admin activity logs.
 * Longer retention (365 days) for compliance purposes.
 */
export async function cleanupOldAdminLogs(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.adminActivityLogs);
  let deletedCount: number;
  if (limit && limit > 0) {
    const rows = await conn.select({ id: adminActivityLogs.id }).from(adminActivityLogs).where(lt(adminActivityLogs.createdAt, cutoff)).limit(limit);
    if (rows.length === 0) {
      deletedCount = 0;
    } else {
      const result = await conn.delete(adminActivityLogs).where(inArray(adminActivityLogs.id, rows.map((r) => r.id)));
      deletedCount = result.rowCount ?? 0;
    }
  } else {
    const result = await conn.delete(adminActivityLogs).where(lt(adminActivityLogs.createdAt, cutoff));
    deletedCount = result.rowCount ?? 0;
  }
  return {
    table: "admin_activity_logs",
    deletedCount,
    retentionDays: retentionDays(RETENTION.adminActivityLogs),
  };
}

/**
 * Removes old agent audit logs.
 */
export async function cleanupOldAgentLogs(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.agentAuditLogs);
  let deletedCount: number;
  if (limit && limit > 0) {
    const rows = await conn.select({ id: agentAuditLogs.id }).from(agentAuditLogs).where(lt(agentAuditLogs.createdAt, cutoff)).limit(limit);
    if (rows.length === 0) {
      deletedCount = 0;
    } else {
      const result = await conn.delete(agentAuditLogs).where(inArray(agentAuditLogs.id, rows.map((r) => r.id)));
      deletedCount = result.rowCount ?? 0;
    }
  } else {
    const result = await conn.delete(agentAuditLogs).where(lt(agentAuditLogs.createdAt, cutoff));
    deletedCount = result.rowCount ?? 0;
  }
  return {
    table: "agent_audit_logs",
    deletedCount,
    retentionDays: retentionDays(RETENTION.agentAuditLogs),
  };
}

/**
 * Removes expired OTP challenges.
 */
export async function cleanupOtpChallenges(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult> {
  const count = await cleanupExpiredOtpChallenges(limit, conn);
  return {
    table: "otp_challenges",
    deletedCount: count,
    retentionDays: retentionDays(RETENTION.otpChallenges),
  };
}

/**
 * Runs all cleanup tasks. Returns a summary of what was cleaned.
 * Each task is independent — a failure in one does not block others.
 * `limit` bounds how many rows each task deletes per pass (resumable).
 */
export async function runFullCleanup(limit?: number, conn: MaintenanceConnection = db): Promise<CleanupResult[]> {
  const results: CleanupResult[] = [];

  const tasks = [
    ["sessions", cleanupExpiredSessions],
    ["notifications", cleanupOldNotifications],
    ["user_activity_logs", cleanupOldActivityLogs],
    ["admin_activity_logs", cleanupOldAdminLogs],
    ["agent_audit_logs", cleanupOldAgentLogs],
    ["otp_challenges", cleanupOtpChallenges],
  ] as const;

  for (const [table, task] of tasks) {
    try {
      results.push(await task(limit, conn));
    } catch (err) {
      if (conn !== db) throw err; // managed retention is rolled back as one job
      console.error(`[cleanup] ${table} failed`, { code: safeServiceErrorCode(err) });
      results.push({
        table,
        deletedCount: -1,
        retentionDays: 0,
      });
    }
  }

  return results;
}
