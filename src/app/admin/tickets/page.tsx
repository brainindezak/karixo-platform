"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, MessageSquare, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>پنل مدیریت</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <h1 className="font-bold text-sm text-white">مدیریت تیکت‌ها و مکالمات پشتیبانی</h1>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="flex items-center gap-2 flex-wrap bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4">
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
                  : "bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white"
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
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState icon={<MessageSquare size={40} className="text-zinc-600" />} title="تیکتی در این وضعیت یافت نشد" />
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
                  className="block bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 transition-all card-lift"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1.5">
                        <h3 className="font-bold text-sm text-white">{t.subject}</h3>
                        <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                        {t.priority === "urgent" && <Badge variant="danger" size="sm">فوری</Badge>}
                      </div>
                      <p className="text-xs text-zinc-300 line-clamp-1 mb-2">{t.description}</p>
                      <div className="flex items-center gap-3 text-[11px] text-zinc-400 flex-wrap">
                        <span className="text-white font-bold">{t.userName || "کاربر کاریکسو"}</span>
                        <span>•</span>
                        <span>{categoryLabels[t.category || "other"] || t.category}</span>
                        <span>•</span>
                        <span>{formatJalaliDate(t.createdAt)}</span>
                        {t.lastReplyAt && <span>آخرین پاسخ: {formatJalaliDate(t.lastReplyAt)}</span>}
                      </div>
                    </div>
                    <ChevronLeft size={16} className="text-zinc-500 shrink-0 mt-1" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
