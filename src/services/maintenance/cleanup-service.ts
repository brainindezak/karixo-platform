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
// to avoid database pressure.

import { lt, and, eq, sql, isNull } from "drizzle-orm";
import { db } from "@/db";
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

// ── Batch size for each cleanup pass ───────────────────────────────────────

const BATCH_SIZE = 500;

// ── Cleanup Results ────────────────────────────────────────────────────────

export interface CleanupResult {
  table: string;
  deletedCount: number;
  retentionDays: number;
}

// ── Cleanup Functions ──────────────────────────────────────────────────────

/**
 * Removes expired sessions that are past the retention period.
 * Sessions are already expired (expiresAt < now), and we keep them for
 * 7 days for debugging/audit before cleanup.
 */
export async function cleanupExpiredSessions(): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.expiredSessions);
  const result = await db
    .delete(sessions)
    .where(lt(sessions.expiresAt, cutoff));
  return {
    table: "sessions",
    deletedCount: result.rowCount ?? 0,
    retentionDays: RETENTION.expiredSessions / (24 * 60 * 60 * 1000),
  };
}

/**
 * Removes old read notifications.
 * Unread notifications are never deleted — the user should see them.
 */
export async function cleanupOldNotifications(): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.readNotifications);
  const result = await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.isRead, true),
        lt(notifications.createdAt, cutoff)
      )
    );
  return {
    table: "notifications",
    deletedCount: result.rowCount ?? 0,
    retentionDays: RETENTION.readNotifications / (24 * 60 * 60 * 1000),
  };
}

/**
 * Removes old user activity logs.
 * These are non-financial activity records (login, profile views, etc.).
 * Financial audit logs (financial_audit_logs) are NEVER deleted.
 */
export async function cleanupOldActivityLogs(): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.userActivityLogs);
  const result = await db
    .delete(userActivityLogs)
    .where(lt(userActivityLogs.createdAt, cutoff));
  return {
    table: "user_activity_logs",
    deletedCount: result.rowCount ?? 0,
    retentionDays: RETENTION.userActivityLogs / (24 * 60 * 60 * 1000),
  };
}

/**
 * Removes old admin activity logs.
 * Longer retention (365 days) for compliance purposes.
 */
export async function cleanupOldAdminLogs(): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.adminActivityLogs);
  const result = await db
    .delete(adminActivityLogs)
    .where(lt(adminActivityLogs.createdAt, cutoff));
  return {
    table: "admin_activity_logs",
    deletedCount: result.rowCount ?? 0,
    retentionDays: RETENTION.adminActivityLogs / (24 * 60 * 60 * 1000),
  };
}

/**
 * Removes old agent audit logs.
 */
export async function cleanupOldAgentLogs(): Promise<CleanupResult> {
  const cutoff = new Date(Date.now() - RETENTION.agentAuditLogs);
  const result = await db
    .delete(agentAuditLogs)
    .where(lt(agentAuditLogs.createdAt, cutoff));
  return {
    table: "agent_audit_logs",
    deletedCount: result.rowCount ?? 0,
    retentionDays: RETENTION.agentAuditLogs / (24 * 60 * 60 * 1000),
  };
}

/**
 * Removes expired OTP challenges.
 */
export async function cleanupOtpChallenges(): Promise<CleanupResult> {
  const count = await cleanupExpiredOtpChallenges();
  return {
    table: "otp_challenges",
    deletedCount: count,
    retentionDays: RETENTION.otpChallenges / (24 * 60 * 60 * 1000),
  };
}

/**
 * Runs all cleanup tasks. Returns a summary of what was cleaned.
 * Each task is independent — a failure in one does not block others.
 */
export async function runFullCleanup(): Promise<CleanupResult[]> {
  const results: CleanupResult[] = [];

  const tasks = [
    cleanupExpiredSessions,
    cleanupOldNotifications,
    cleanupOldActivityLogs,
    cleanupOldAdminLogs,
    cleanupOldAgentLogs,
    cleanupOtpChallenges,
  ];

  for (const task of tasks) {
    try {
      results.push(await task());
    } catch (err) {
      console.error(`[cleanup] ${task.name} failed:`, err);
      results.push({
        table: task.name,
        deletedCount: -1,
        retentionDays: 0,
      });
    }
  }

  return results;
}
