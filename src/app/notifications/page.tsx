"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Bell, CheckCheck, Circle, CreditCard, MessageSquare, ShieldCheck, FileText, Info, Star, AlertTriangle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime } from "@/core/utils/jalali";
import { showToast, ToastContainer } from "@/components/ui/Toast";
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
  offer: { icon: <FileText size={16} />, color: "text-blue-400" },
  payment: { icon: <CreditCard size={16} />, color: "text-emerald-400" },
  chat: { icon: <MessageSquare size={16} />, color: "text-cyan-400" },
  verification: { icon: <ShieldCheck size={16} />, color: "text-emerald-400" },
  system: { icon: <Info size={16} />, color: "text-zinc-400" },
  request: { icon: <FileText size={16} />, color: "text-amber-400" },
  review: { icon: <Star size={16} />, color: "text-amber-400" },
  dispute: { icon: <AlertTriangle size={16} />, color: "text-red-400" },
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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans pb-20">
      <ToastContainer />

      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به صفحه اصلی</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Bell size={16} className="text-blue-400" />
            <span>مرکز اعلان‌ها و پیام‌های سیستمی</span>
            {unreadCount > 0 && <Badge variant="danger" size="sm">{unreadCount.toLocaleString("fa-IR")}</Badge>}
          </div>
          {unreadCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={markAllRead} className="text-xs text-zinc-300">
              <CheckCheck size={13} className="ml-1" />
              خواندن همه
            </Button>
          ) : (
            <div className="w-16" />
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full space-y-6">
        {/* Filter tabs */}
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
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                filter === tab.id
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl bg-zinc-900/60" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState
              icon={<Bell size={36} className="text-zinc-600" />}
              title={filter === "unread" ? "اعلان خوانده نشده‌ای ندارید" : "اعلانی برای نمایش وجود ندارد"}
              description="تمام پیام‌ها و تغییرات وضعیت سفارش‌ها در این بخش به اطلاع شما خواهد رسید."
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((notif) => {
              const meta = typeIcons[notif.type] || { icon: <Bell size={16} />, color: "text-zinc-400" };
              const content = (
                <div
                  className={`flex items-start gap-3 p-4 rounded-2xl border transition-all card-lift ${
                    notif.isRead
                      ? "bg-zinc-900/60 border-zinc-800/80"
                      : "bg-blue-950/20 border-blue-500/30"
                  }`}
                >
                  <div className={`w-9 h-9 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0 ${meta.color}`}>
                    {meta.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h4 className="font-bold text-xs sm:text-sm text-white flex items-center gap-2">
                        {notif.title}
                        {!notif.isRead && <Circle size={7} className="fill-blue-400 text-blue-400" />}
                      </h4>
                      <span className="text-[10px] text-zinc-400 shrink-0">{formatRelativeTime(notif.createdAt)}</span>
                    </div>
                    {notif.body && <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">{notif.body}</p>}
                  </div>
                </div>
              );

              // The click target is the wrapper, not the card body: a real
              // <button> when the notification has no destination, and the
              // <Link> itself when it does (a button may not nest in a link).
              if (notif.link) {
                return (
                  <Link
                    key={notif.id}
                    href={notif.link as any}
                    className="block hover:opacity-90 transition-opacity cursor-pointer"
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
                  className="block w-full text-right cursor-pointer"
                  aria-label={`علامت‌گذاری به عنوان خوانده‌شده: ${notif.title}`}
                  onClick={() => markRead(notif.id)}
                >
                  {content}
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
