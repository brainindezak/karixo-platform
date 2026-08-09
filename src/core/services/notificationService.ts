// ─── KARIXO NOTIFICATION SERVICE ──────────────────────────────────────────

import { apiService } from "./apiService";

export interface Notification {
  id: string;
  type: "info" | "success" | "warning" | "error" | "chat" | "payment" | "verification" | "request" | "offer" | "system";
  title: string;
  body?: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

type NotificationCallback = (notifications: Notification[]) => void;

class NotificationService {
  private notifications: Notification[] = [];
  private unreadCount = 0;
  private listeners: NotificationCallback[] = [];
  private pollInterval: ReturnType<typeof setInterval> | null = null;

  subscribe(callback: NotificationCallback): () => void {
    this.listeners.push(callback);
    callback([...this.notifications]);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  private notify() {
    this.unreadCount = this.notifications.filter((n) => !n.isRead).length;
    this.listeners.forEach((cb) => cb([...this.notifications]));
  }

  getUnreadCount(): number {
    return this.unreadCount;
  }

  async fetchNotifications(): Promise<void> {
    const res = await apiService.get<Notification[]>("/notifications");
    if (res.success && res.data) {
      this.notifications = res.data;
      this.notify();
    }
  }

  async markAsRead(notificationId: string): Promise<void> {
    await apiService.patch(`/notifications/${notificationId}/read`);
    const notif = this.notifications.find((n) => n.id === notificationId);
    if (notif) {
      notif.isRead = true;
      this.notify();
    }
  }

  async markAllAsRead(): Promise<void> {
    await apiService.patch("/notifications/read-all");
    this.notifications.forEach((n) => (n.isRead = true));
    this.notify();
  }

  addLocal(notification: Omit<Notification, "id" | "isRead" | "createdAt">) {
    const newNotif: Notification = {
      ...notification,
      id: `local_${Date.now()}`,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.notifications.unshift(newNotif);
    this.notify();
  }

  startPolling(intervalMs = 30000) {
    this.stopPolling();
    this.pollInterval = setInterval(() => this.fetchNotifications(), intervalMs);
  }

  stopPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }
}

export const notificationService = new NotificationService();
