"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { MessageSquare, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { StaffPage } from "@/components/layout/StaffPage";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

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
  in_progress: { label: "در جریان بررسی", variant: "info" },
  waiting_user: { label: "در انتظار پاسخ کاربر", variant: "warning" },
  resolved: { label: "حل شده", variant: "success" },
  closed: { label: "بسته شده", variant: "default" },
};

const categoryLabels: Record<string, string> = {
  dispute: "داوری و اختلاف",
  technical: "پشتیبانی فنی",
  financial: "امور مالی، پرداخت و تسویه",
  verification: "احراز هویت",
  other: "عمومی و سایر",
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
    <StaffPage title="مدیریت تیکت‌ها و مکالمات پشتیبانی" maxWidth="5xl">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-4">
          {["all", "open", "in_progress", "waiting_user", "resolved", "closed"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                playClickTick();
                setFilter(s);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filter === s
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "border border-border bg-surface-muted text-text-muted hover:text-text"
              }`}
            >
              {s === "all" ? "همه تیکت‌ها" : statusMeta[s]?.label || s}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="surface-card p-8 text-center">
            <EmptyState icon={<MessageSquare size={40} />} title="تیکتی در این وضعیت یافت نشد" />
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((t) => {
              const meta = statusMeta[t.status] || { label: t.status, variant: "default" as const };
              return (
                <Link
                  key={t.id}
                  href={`/support/${t.id}`}
                  onClick={playClickTick}
                  className="surface-card surface-card-hover card-lift block p-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1.5">
                        <h3 className="text-sm font-bold text-text">{t.subject}</h3>
                        <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                        {t.priority === "urgent" && <Badge variant="danger" size="sm">فوری</Badge>}
                      </div>
                      <p className="mb-2 line-clamp-1 text-xs text-text-secondary">{t.description}</p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
                        <span className="font-bold text-text">{t.userName || "کاربر کاریکسو"}</span>
                        <span>•</span>
                        <span>{categoryLabels[t.category || "other"] || t.category}</span>
                        <span>•</span>
                        <span>{formatJalaliDate(t.createdAt)}</span>
                        {t.lastReplyAt && <span>آخرین پاسخ: {formatJalaliDate(t.lastReplyAt)}</span>}
                      </div>
                    </div>
                    <ChevronLeft size={16} className="mt-1 shrink-0 text-text-faint" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </StaffPage>
  );
}
