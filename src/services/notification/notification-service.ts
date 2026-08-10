// ─── KARIXO NOTIFICATION SERVICE ───────────────────────────────────────────
// Single entry point for creating notifications. Business events call this
// service — never a channel implementation directly.
//
// Channel model: NOTIFICATION_CHANNELS env selects the active channels
// (comma-separated, e.g. "in_app" today; "in_app,sms,email" later). Each
// channel is an implementation of NotificationChannel.

import type { NotificationType } from "@/app/api/_lib/notify-types";
import { getUserNotifications, markNotificationRead } from "@/app/api/_lib/notify";
import type { NotificationChannel, NotificationChannelInput, ChannelResult } from "./notification-channels";
import { InAppNotificationChannel } from "./notification-channels";

export interface SendNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  metadata?: Record<string, unknown>;
}

function resolveChannels(): NotificationChannel[] {
  const configured = (process.env.NOTIFICATION_CHANNELS || "in_app")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  const channels: NotificationChannel[] = [];
  for (const name of configured) {
    switch (name) {
      case "in_app":
        channels.push(new InAppNotificationChannel());
        break;
      // case "sms": channels.push(new SmsNotificationChannel()); break;
      // case "email": channels.push(new EmailNotificationChannel()); break;
      // case "push": channels.push(new PushNotificationChannel()); break;
      default:
        break;
    }
  }
  // Always fall back to in-app so notifications are never silently lost.
  if (channels.length === 0) channels.push(new InAppNotificationChannel());
  return channels;
}

export class NotificationService {
  private channels: NotificationChannel[] | null = null;

  private getChannels(): NotificationChannel[] {
    if (!this.channels) this.channels = resolveChannels();
    return this.channels;
  }

  /** Fans out to every active channel. In-app failures are non-fatal. */
  async send(input: SendNotificationInput): Promise<ChannelResult[]> {
    const results: ChannelResult[] = [];
    for (const channel of this.getChannels()) {
      try {
        const result = await channel.deliver(input);
        results.push(result);
      } catch (err) {
        results.push({
          delivered: false,
          channel: channel.name,
          error: err instanceof Error ? err.message : "unknown",
        });
      }
    }
    return results;
  }

  /** Alias for send() with the same semantics. */
  async create(input: SendNotificationInput): Promise<ChannelResult[]> {
    return this.send(input);
  }

  /** Broadcasts the same notification to multiple users. */
  async broadcast(
    inputs: SendNotificationInput[]
  ): Promise<Array<{ userId: string; results: ChannelResult[] }>> {
    const all: Array<{ userId: string; results: ChannelResult[] }> = [];
    for (const input of inputs) {
      all.push({ userId: input.userId, results: await this.send(input) });
    }
    return all;
  }

  async listForUser(userId: string) {
    return getUserNotifications(userId);
  }

  async markRead(userId: string, notificationId: string) {
    return markNotificationRead(userId, notificationId);
  }
}

export const notificationService = new NotificationService();
export type { NotificationChannelInput, ChannelResult };
