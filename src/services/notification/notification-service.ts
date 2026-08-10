// ─── KARIXO NOTIFICATION SERVICE ───────────────────────────────────────────
// Single entry point for creating notifications. Today: in-app (PostgreSQL).
// Future channels (SMS, Email, Push, WhatsApp) plug in as channel providers
// without changing call sites.

import type { NotificationType } from "@/app/api/_lib/notify-types";
import { createNotification, getUserNotifications, markNotificationRead } from "@/app/api/_lib/notify";

export interface SendNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  metadata?: Record<string, unknown>;
}

export class NotificationService {
  /**
   * Creates an in-app notification (persisted). Future: fan-out to SMS /
   * email / push channel providers here.
   */
  async send(input: SendNotificationInput) {
    return createNotification(input);
  }

  /** Alias for send() with the same semantics. */
  async create(input: SendNotificationInput) {
    return createNotification(input);
  }

  /** Broadcasts the same notification to multiple users. */
  async broadcast(
    inputs: SendNotificationInput[]
  ): Promise<Array<{ userId: string; id: string | null }>> {
    const results = [];
    for (const input of inputs) {
      const n = await createNotification(input);
      results.push({ userId: input.userId, id: n?.id ?? null });
    }
    return results;
  }

  async listForUser(userId: string) {
    return getUserNotifications(userId);
  }

  async markRead(userId: string, notificationId: string) {
    return markNotificationRead(userId, notificationId);
  }
}

export const notificationService = new NotificationService();
