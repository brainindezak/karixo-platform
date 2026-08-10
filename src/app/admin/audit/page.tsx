"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Search, ScrollText } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatJalaliTime } from "@/core/utils/jalali";

// ─── KARIXO ADMIN AUDIT (final completion) ──────────────────────────────────
// Real activity trail from the audit API (user_activity_logs table) — the
// append-only log written by every meaningful platform action.

interface ActivityRow {
  id: string;
  userName: string | null;
  userRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

const ACTION_LABELS: Record<string, string> = {
  offer_created: "ثبت پیشنهاد",
  offer_updated: "ویرایش پیشنهاد",
  offer_withdrawn: "لغو پیشنهاد",
  offer_accepted: "پذیرش پیشنهاد",
  offer_rejected: "رد پیشنهاد",
  payment_confirmed: "تایید پرداخت",
  refund_requested: "درخواست بازگشت وجه",
  refund_approved: "تایید بازگشت وجه",
  refund_completed: "بازگشت وجه انجام شد",
  refund_rejected: "رد بازگشت وجه",
  escrow_settled: "تسویه صندوق امانت",
  escrow_release_requested: "درخواست آزادسازی وجه",
  withdrawal_requested: "درخواست برداشت",
  withdrawal_approved: "تایید برداشت",
  withdrawal_rejected: "رد برداشت",
  message_sent: "ارسال پیام",
  ticket_created: "ثبت تیکت",
  ticket_replied: "پاسخ تیکت",
  login_success: "ورود موفق",
  login_failed: "ورود ناموفق",
  profile_updated: "به‌روزرسانی پروفایل",
  specialist_profile_updated: "به‌روزرسانی پروفایل متخصص",
  portfolio_item_created: "افزودن نمونه‌کار",
  portfolio_item_deleted: "حذف نمونه‌کار",
  bank_card_added: "افزودن کارت بانکی",
  bank_card_deleted: "حذف کارت بانکی",
  verification_document_uploaded: "بارگذاری مدرک احراز",
  verification_document_approved: "تایید مدرک احراز",
  verification_document_rejected: "رد مدرک احراز",
  user_blocked: "مسدودسازی کاربر",
  user_unblocked: "رفع مسدودیت",
  conversation_cleared: "پاک کردن گفتگو",
};

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    fetch(`/api/admin/activity-log?${params.toString()}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setLogs(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search]);

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">گزارش حسابرسی</h1>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="relative max-w-sm">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی عملیات یا کاربر..."
            className="w-full bg-surface border border-border rounded-xl pr-9 pl-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 5 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText size={40} />}
            title="رویدادی یافت نشد"
            description="فعالیت‌های مهم کاربران به صورت خودکار در این گزارش ثبت می‌شوند"
          />
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div key={log.id} className="bg-surface border border-border rounded-2xl p-4 flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-medium text-sm">{log.userName || "کاربر"}</span>
                    <Badge variant="default" size="sm">{log.userRole || "—"}</Badge>
                  </div>
                  <p className="text-xs text-text-secondary">
                    {ACTION_LABELS[log.action] || log.action}
                    <span className="text-text-faint font-mono mr-2" dir="ltr">
                      {log.entityType}:{log.entityId?.slice(0, 12) || "—"}
                    </span>
                  </p>
                  {log.metadata && Object.keys(log.metadata).length > 0 && (
                    <p className="text-[10px] text-text-faint font-mono mt-1" dir="ltr">
                      {JSON.stringify(log.metadata).slice(0, 140)}
                    </p>
                  )}
                </div>
                <div className="text-[10px] text-text-muted shrink-0 text-left" dir="ltr">
                  <div>{formatJalaliDate(log.createdAt)}</div>
                  <div>{formatJalaliTime(new Date(log.createdAt))}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
