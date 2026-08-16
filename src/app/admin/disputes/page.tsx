"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Scale, ShieldAlert, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

interface Dispute {
  id: string;
  requestId: string;
  requestTitle: string | null;
  filedByName: string | null;
  filedByRole: string;
  reason: string;
  description: string | null;
  status: string;
  resolution: string | null;
  createdAt: string;
}

const statusMeta: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  opened: { label: "ثبت شده", variant: "danger" },
  under_review: { label: "در حال بررسی داوری", variant: "warning" },
  waiting_evidence: { label: "در انتظار مدارک تکمیلی", variant: "warning" },
  decision_made: { label: "رای داوری صادر شد", variant: "info" },
  closed: { label: "مختومه", variant: "success" },
};

const roleLabels: Record<string, string> = { client: "کارفرما", specialist: "متخصص" };

export default function AdminDisputesPage() {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/disputes", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setDisputes(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
            <h1 className="font-bold text-sm text-white">مرکز داوری و حل اختلاف کاریکسو</h1>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : disputes.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-10 text-center">
            <EmptyState
              icon={<Scale size={40} className="text-zinc-600" />}
              title="پرونده اختلاف بازی وجود ندارد"
              description="تمام پروژه‌ها در سلامت کامل و با تایید طرفین در جریان هستند."
            />
          </div>
        ) : (
          <div className="space-y-3">
            {disputes.map((d) => {
              const meta = statusMeta[d.status] || { label: d.status, variant: "default" as const };
              return (
                <div key={d.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-red-500/30 transition-all card-lift">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1.5">
                        <Link href={`/requests/${d.requestId}`} className="font-bold text-sm text-white hover:text-blue-400">
                          {d.requestTitle || d.requestId}
                        </Link>
                        <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                      </div>
                      <p className="text-xs text-zinc-300">شاکی ({roleLabels[d.filedByRole] || d.filedByRole}): {d.filedByName || "—"}</p>
                      <p className="text-xs text-red-400 mt-1 font-bold">علت: {d.reason}</p>
                      {d.description && <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{d.description}</p>}
                      <p className="text-[10px] text-zinc-500 mt-2">{formatJalaliDate(d.createdAt)}</p>
                    </div>
                    {d.resolution && (
                      <Badge variant="info" size="sm" className="shrink-0">{d.resolution}</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
