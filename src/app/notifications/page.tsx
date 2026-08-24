"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Circle, CreditCard, MessageSquare, ShieldCheck, FileText, Info, Star, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime } from "@/core/utils/jalali";
import { showToast } from "@/components/ui/Toast";
import { playClickTick } from "@/core/sound/soundEngine";

interface Notification {
  id: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

const typeIcons: Record<string, { icon: React.ReactNode; color: string }> = {
  offer: { icon: <FileText size={16} />, color: "text-accent" },
  payment: { icon: <CreditCard size={16} />, color: "text-success" },
  chat: { icon: <MessageSquare size={16} />, color: "text-info" },
  verification: { icon: <ShieldCheck size={16} />, color: "text-success" },
  system: { icon: <Info size={16} />, color: "text-text-muted" },
  request: { icon: <FileText size={16} />, color: "text-warning" },
  review: { icon: <Star size={16} />, color: "text-warning" },
  dispute: { icon: <AlertTriangle size={16} />, color: "text-danger" },
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");

  useEffect(() => {
    fetch("/api/notifications", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => { if (d.success) setNotifications(d.data); })
      .catch(() => setNotifications([]))
      .finally(() => setLoading(false));
  }, []);

  const markAllRead = async () => {
    playClickTick();
    await fetch("/api/notifications/read-all", { method: "PATCH", headers: authHeaders() }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    showToast("success", "تمام اعلان‌ها خوانده شدند");
  };

  const markRead = async (id: string) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH", headers: authHeaders() }).catch(() => {});
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isRead: true } : n));
  };

  const filtered = notifications.filter((n) => {
    if (filter === "unread") return !n.isRead;
    if (filter === "read") return n.isRead;
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/"
          backLabel="بازگشت به صفحه اصلی"
          title="مرکز اعلان‌ها"
          actions={
            unreadCount > 0 ? (
              <Button variant="ghost" size="sm" onClick={markAllRead}>
                <CheckCheck size={13} />
                خواندن همه
                <Badge variant="danger" size="sm">{unreadCount.toLocaleString("fa-IR")}</Badge>
              </Button>
            ) : undefined
          }
        />

        <div className="flex gap-2 overflow-x-auto">
          {[
            { id: "all", label: "همه اعلان‌ها" },
            { id: "unread", label: "خوانده نشده" },
            { id: "read", label: "خوانده شده" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                playClickTick();
                setFilter(tab.id as typeof filter);
              }}
              className={`cursor-pointer whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                filter === tab.id
                  ? "bg-accent text-white shadow-sm"
                  : "border border-border bg-surface text-text-muted hover:text-text"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="surface-card">
            <EmptyState
              icon={<Bell size={32} />}
              title={filter === "unread" ? "اعلان خوانده نشده‌ای ندارید" : "اعلانی برای نمایش وجود ندارد"}
              description="تمام پیام‌ها و تغییرات وضعیت سفارش‌ها در این بخش به اطلاع شما خواهد رسید."
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((notif) => {
              const meta = typeIcons[notif.type] || { icon: <Bell size={16} />, color: "text-text-muted" };
              const content = (
                <div
                  className={`flex items-start gap-3 rounded-2xl border p-4 transition-all ${
                    notif.isRead
                      ? "border-border bg-surface"
                      : "border-accent/30 bg-accent/8"
                  }`}
                >
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted ${meta.color}`}>
                    {meta.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <h4 className="flex items-center gap-2 text-sm font-bold text-text">
                        {notif.title}
                        {!notif.isRead && <Circle size={7} className="fill-accent text-accent" />}
                      </h4>
                      <span className="shrink-0 text-[11px] text-text-muted">{formatRelativeTime(notif.createdAt)}</span>
                    </div>
                    {notif.body && <p className="line-clamp-2 text-xs leading-relaxed text-text-secondary">{notif.body}</p>}
                  </div>
                </div>
              );

              if (notif.link) {
                return (
                  <Link
                    key={notif.id}
                    href={notif.link as never}
                    className="block cursor-pointer transition-opacity hover:opacity-90"
                    onClick={() => !notif.isRead && markRead(notif.id)}
                  >
                    {content}
                  </Link>
                );
              }
              if (notif.isRead) return <div key={notif.id}>{content}</div>;
              return (
                <button
                  key={notif.id}
                  type="button"
                  className="block w-full cursor-pointer text-right"
                  aria-label={`علامت‌گذاری به عنوان خوانده‌شده: ${notif.title}`}
                  onClick={() => markRead(notif.id)}
                >
                  {content}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </AppPage>
  );
}
