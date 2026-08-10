// ─── KARIXO NOTIFICATION CHANNEL PROVIDERS ─────────────────────────────────
// Channel abstraction: business events call the notification service, which
// fans out to the configured channels (in_app today; sms/email/push plug in
// later). No business code depends on a channel implementation.

import type { NotificationType } from "@/app/api/_lib/notify-types";

export interface NotificationChannelInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  metadata?: Record<string, unknown>;
}

export interface ChannelResult {
  delivered: boolean;
  /** Channel name (for observability). */
  channel: string;
  error?: string;
}

export interface NotificationChannel {
  readonly name: string;
  deliver(input: NotificationChannelInput): Promise<ChannelResult>;
}

/**
 * In-app channel — persists to PostgreSQL via the notify helper.
 * This is the only channel wired today.
 */
export class InAppNotificationChannel implements NotificationChannel {
  readonly name = "in_app";

  async deliver(input: NotificationChannelInput): Promise<ChannelResult> {
    try {
      const { createNotification } = await import("@/app/api/_lib/notify");
      const created = await createNotification({
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link,
        metadata: input.metadata,
      });
      return { delivered: !!created, channel: this.name };
    } catch (err) {
      return {
        delivered: false,
        channel: this.name,
        error: err instanceof Error ? err.message : "unknown",
      };
    }
  }
}

// Future channels implement the same interface:
//   export class SmsNotificationChannel implements NotificationChannel { … }
//   export class EmailNotificationChannel implements NotificationChannel { … }
//   export class PushNotificationChannel implements NotificationChannel { … }
