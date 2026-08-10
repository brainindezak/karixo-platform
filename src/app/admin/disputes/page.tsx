"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Scale } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";

// ─── KARIXO ADMIN DISPUTES (final completion) ───────────────────────────────
// Real dispute records from PostgreSQL (honest empty state until the first
// dispute is opened through the lifecycle).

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
  under_review: { label: "در حال بررسی", variant: "warning" },
  waiting_evidence: { label: "در انتظار مدرک", variant: "warning" },
  decision_made: { label: "تصمیم گرفته شد", variant: "info" },
  closed: { label: "بسته شد", variant: "success" },
};

const roleLabels: Record<string, string> = { client: "مشتری", specialist: "متخصص" };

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
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">اختلافات</h1>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : disputes.length === 0 ? (
          <EmptyState
            icon={<Scale size={40} />}
            title="اختلافی ثبت نشده است"
            description="هنگامی که مشتری یا متخصصی اختلافی را از چرخه پروژه ثبت کند، اینجا نمایش داده می‌شود"
          />
        ) : (
          <div className="space-y-3">
            {disputes.map((d) => {
              const meta = statusMeta[d.status] || { label: d.status, variant: "default" as const };
              return (
                <div key={d.id} className="bg-surface border border-border rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <Link href={`/requests/${d.requestId}`} className="font-bold text-sm hover:text-accent">
                          {d.requestTitle || d.requestId}
                        </Link>
                        <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                      </div>
                      <p className="text-xs text-text-secondary">{roleLabels[d.filedByRole] || d.filedByRole}: {d.filedByName || "—"}</p>
                      <p className="text-xs text-text-muted mt-1">{d.reason}</p>
                      {d.description && <p className="text-xs text-text-secondary mt-1 leading-relaxed">{d.description}</p>}
                      <p className="text-[10px] text-text-faint mt-1.5">{formatJalaliDate(d.createdAt)}</p>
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
      </div>
    </div>
  );
}
