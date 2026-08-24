// ─── KARIXO NOTIFICATION SERVICE (server-side) ────────────────────────────
// Persistence layer for user notifications. All important events create
// notifications through this service; the API surface reads them back.

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import type { NotificationType } from "./notify-types";

export interface NotificationOutput {
  id: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  metadata?: Record<string, unknown>;
}): Promise<NotificationOutput | null> {
  if (!input.userId || !input.title) return null;
  try {
    const [row] = await db
      .insert(notifications)
      .values({
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
        metadata: input.metadata ?? {},
      })
      .returning();
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body ?? undefined,
      link: row.link ?? undefined,
      isRead: row.isRead,
      createdAt: row.createdAt.toISOString(),
    };
  } catch {
    // Notification failures are non-fatal for the originating operation.
    return null;
  }
}

export async function getUserNotifications(
  userId: string
): Promise<NotificationOutput[]> {
  // Bounded: the panel shows recent notifications; an account that has
  // accumulated years of rows must not pull them all on every poll.
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(100);

  return rows.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body ?? undefined,
    link: n.link ?? undefined,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
  }));
}

export async function markNotificationRead(userId: string, id: string): Promise<boolean> {
  // Ownership is enforced by the WHERE clause (user + id) — a user can only
  // mark their own notifications read.
  const [row] = await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ id: notifications.id });
  return !!row;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(eq(notifications.userId, userId));
}
