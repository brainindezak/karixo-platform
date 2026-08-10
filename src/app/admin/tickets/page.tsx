"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, MessageSquare, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";

// ─── KARIXO ADMIN TICKETS (final completion) ────────────────────────────────
// Real tickets from PostgreSQL (staff scope returns every ticket).

interface Ticket {
  id: string;
  subject: string;
  description: string | null;
  status: string;
  priority: string;
  category: string | null;
  relatedRequestId: string | null;
  createdAt: string;
  updatedAt: string;
  lastReplyAt: string | null;
  userName: string | null;
}

const statusMeta: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  open: { label: "باز", variant: "danger" },
  in_progress: { label: "در جریان", variant: "info" },
  waiting_user: { label: "در انتظار کاربر", variant: "warning" },
  resolved: { label: "حل شده", variant: "success" },
  closed: { label: "بسته", variant: "default" },
};

const categoryLabels: Record<string, string> = {
  dispute: "اختلاف",
  technical: "فنی",
  financial: "مالی",
  verification: "احراز هویت",
  other: "سایر",
};

export default function AdminTicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let active = true;
    fetch("/api/tickets", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setTickets(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = filter === "all" ? tickets : tickets.filter((t) => t.status === filter);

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
            <h1 className="font-bold">تیکت‌های پشتیبانی</h1>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center gap-2 flex-wrap">
          {["all", "open", "in_progress", "waiting_user", "resolved", "closed"].map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                filter === s
                  ? "bg-accent text-white border-accent"
                  : "bg-surface text-text-secondary border-border hover:text-text"
              }`}
            >
              {s === "all" ? "همه" : statusMeta[s]?.label || s}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<MessageSquare size={40} />} title="تیکتی یافت نشد" description="هیچ تیکتی در این وضعیت وجود ندارد" />
        ) : (
          <div className="space-y-3">
            {filtered.map((t) => {
              const meta = statusMeta[t.status] || { label: t.status, variant: "default" as const };
              return (
                <Link
                  key={t.id}
                  href={`/support/${t.id}`}
                  className="block bg-surface border border-border rounded-2xl p-4 hover:border-border-light transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h3 className="font-bold text-sm">{t.subject}</h3>
                        <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                        {t.priority === "high" && <Badge variant="danger" size="sm">اولویت بالا</Badge>}
                      </div>
                      <p className="text-xs text-text-secondary line-clamp-1">{t.description}</p>
                      <div className="flex items-center gap-3 text-[10px] text-text-muted mt-1.5 flex-wrap">
                        <span>{t.userName || "کاربر"}</span>
                        <span>{categoryLabels[t.category || "other"] || t.category}</span>
                        <span>{formatJalaliDate(t.createdAt)}</span>
                        {t.lastReplyAt && <span>آخرین پاسخ: {formatJalaliDate(t.lastReplyAt)}</span>}
                      </div>
                    </div>
                    <ChevronLeft size={16} className="text-text-faint shrink-0 mt-1" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
