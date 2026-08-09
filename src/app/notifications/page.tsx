"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Bell, CheckCheck, Circle, CreditCard, MessageSquare, ShieldCheck, FileText, Info, Star, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatRelativeTime } from "@/core/utils/jalali";
import { showToast, ToastContainer } from "@/components/ui/Toast";

interface Notification {
  id: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

const MOCK_NOTIFICATIONS: Notification[] = [
  { id: "n1", type: "offer", title: "پیشنهاد جدید دریافت شد", body: "متخصص مهدی کریمی برای درخواست نظافت منزل پیشنهاد ارسال کرد", isRead: false, link: "/client/requests/req_002", createdAt: new Date(Date.now() - 300000).toISOString() },
  { id: "n2", type: "payment", title: "پرداخت با موفقیت انجام شد", body: "مبلغ ۹۵۰,۰۰۰ تومان در صندوق امانت ذخیره شد", isRead: false, link: "/client/requests/req_003", createdAt: new Date(Date.now() - 3600000).toISOString() },
  { id: "n3", type: "chat", title: "پیام جدید دارید", body: "حسین رضایی: بله، فردا ساعت ۱۰ صبح خدمتتون میرسم", isRead: true, link: "/chat", createdAt: new Date(Date.now() - 7200000).toISOString() },
  { id: "n4", type: "verification", title: "احراز هویت تایید شد", body: "مدارک شما توسط تیم کاریکسو تایید شد", isRead: true, link: "/specialist/verification", createdAt: new Date(Date.now() - 86400000).toISOString() },
  { id: "n5", type: "review", title: "نظر جدید ثبت شد", body: "علی محمدی برای شما نظر ۵ ستاره ثبت کرد", isRead: true, link: "/specialist/profile", createdAt: new Date(Date.now() - 172800000).toISOString() },
  { id: "n6", type: "dispute", title: "اختلاف جدید ثبت شد", body: "مشتری برای درخواست شما اختلاف ثبت کرده است", isRead: false, link: "/admin/disputes", createdAt: new Date(Date.now() - 259200000).toISOString() },
];

const typeIcons: Record<string, { icon: React.ReactNode; color: string }> = {
  offer: { icon: <FileText size={18} />, color: "text-[#3b82f6]" },
  payment: { icon: <CreditCard size={18} />, color: "text-[#22c55e]" },
  chat: { icon: <MessageSquare size={18} />, color: "text-[#3b82f6]" },
  verification: { icon: <ShieldCheck size={18} />, color: "text-[#22c55e]" },
  system: { icon: <Info size={18} />, color: "text-[#a1a1aa]" },
  request: { icon: <FileText size={18} />, color: "text-[#f59e0b]" },
  review: { icon: <Star size={18} />, color: "text-[#f59e0b]" },
  dispute: { icon: <AlertTriangle size={18} />, color: "text-[#ef4444]" },
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((d) => { if (d.success) setNotifications(d.data); })
      .catch(() => setNotifications(MOCK_NOTIFICATIONS))
      .finally(() => setLoading(false));
  }, []);

  const markAllRead = async () => {
    await fetch("/api/notifications/read-all", { method: "PATCH" }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    showToast("success", "تمام اعلان‌ها خوانده شدند");
  };

  const markRead = async (id: string) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" }).catch(() => {});
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isRead: true } : n));
  };

  const filtered = notifications.filter((n) => {
    if (filter === "unread") return !n.isRead;
    if (filter === "read") return n.isRead;
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-[#09090b] pb-20">
      <ToastContainer />

      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm flex items-center gap-2">
            <Bell size={16} />
            اعلان‌ها {unreadCount > 0 && <Badge variant="danger" size="sm">{unreadCount}</Badge>}
          </h1>
          {unreadCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={markAllRead}>
              <CheckCheck size={14} />
              خواندن همه
            </Button>
          ) : (
            <div className="w-16" />
          )}
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        {/* Filter tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto">
          {[
            { id: "all", label: "همه" },
            { id: "unread", label: "خوانده نشده" },
            { id: "read", label: "خوانده شده" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                filter === tab.id
                  ? "bg-[#3b82f6] text-white"
                  : "bg-[#18181b] border border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center text-[#a1a1aa]">در حال بارگذاری...</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="🔔"
            title={filter === "unread" ? "اعلان خوانده نشده‌ای ندارید" : "اعلانی ندارید"}
            description={filter === "unread" ? "همه اعلان‌ها را خوانده‌اید" : "هیچ اعلان جدیدی برای شما وجود ندارد"}
          />
        ) : (
          <div className="space-y-2">
            {filtered.map((notif) => {
              const meta = typeIcons[notif.type] || { icon: <Bell size={18} />, color: "text-[#a1a1aa]" };
              const content = (
                <div
                  className={`flex items-start gap-3 p-4 rounded-2xl border transition-all cursor-pointer ${
                    notif.isRead
                      ? "bg-[#18181b] border-[#27272a]"
                      : "bg-[#3b82f6]/5 border-[#3b82f6]/20"
                  }`}
                  onClick={() => !notif.isRead && markRead(notif.id)}
                >
                  <div className={`w-10 h-10 rounded-xl bg-[#09090b] flex items-center justify-center shrink-0 ${meta.color}`}>
                    {meta.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h4 className="font-bold text-sm flex items-center gap-2">
                        {notif.title}
                        {!notif.isRead && <Circle size={8} className="fill-[#3b82f6] text-[#3b82f6]" />}
                      </h4>
                      <span className="text-[10px] text-[#71717a] shrink-0">{formatRelativeTime(notif.createdAt)}</span>
                    </div>
                    {notif.body && <p className="text-xs text-[#a1a1aa] leading-relaxed line-clamp-2">{notif.body}</p>}
                  </div>
                </div>
              );

              if (notif.link) {
                return (
                  <Link key={notif.id} href={notif.link as any} className="block hover:opacity-90 transition-opacity">
                    {content}
                  </Link>
                );
              }
              return <div key={notif.id}>{content}</div>;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
