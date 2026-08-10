"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { ArrowRight, AlertTriangle, FileText, DollarSign, CheckCircle, XCircle, ShieldCheck, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Textarea } from "@/components/ui/Textarea";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

// ─── KARIXO ADMIN DISPUTE DETAIL (stability pass) ───────────────────────────
// Real dispute context from PostgreSQL + real decisions (close / release /
// refund) with actual financial effects. No mock data, no fake timeouts.

interface DisputeDetail {
  id: string;
  requestId: string;
  requestTitle: string | null;
  requestStatus: string | null;
  filedById: string;
  filedByName: string | null;
  filedByRole: string;
  clientName: string | null;
  specialistName: string | null;
  reason: string;
  description: string | null;
  evidence: string[];
  status: string;
  decision: string | null;
  resolution: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  escrowStatus: string | null;
  escrowAmount: number | null;
  escrowSettlement: number | null;
}

const statusMeta: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  opened: { label: "ثبت شده", variant: "danger" },
  under_review: { label: "در حال بررسی", variant: "warning" },
  waiting_evidence: { label: "در انتظار مدرک", variant: "warning" },
  decision_made: { label: "تصمیم گرفته شد", variant: "info" },
  closed: { label: "بسته شد", variant: "success" },
};

export default function AdminDisputeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [dispute, setDispute] = useState<DisputeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState("");
  const [confirm, setConfirm] = useState<"release" | "refund" | "close" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    fetch(`/api/admin/disputes/${id}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setDispute(d.data);
        else showToast("error", d.message || "اختلاف یافت نشد");
      })
      .catch(() => showToast("error", "خطا در دریافت اطلاعات"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleDecision = async () => {
    if (!confirm) return;
    if (!decision.trim() && confirm !== "close") {
      showToast("error", "متن تصمیم داوری را وارد کنید");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/disputes/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action: confirm, note: decision.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "تصمیم ثبت شد");
        setConfirm(null);
        setDecision("");
        load();
      } else {
        showToast("error", data.message || "خطا در ثبت تصمیم");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg p-8">
        <div className="max-w-5xl mx-auto space-y-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  if (!dispute) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center flex-col gap-4">
        <p className="text-text-secondary">اختلاف یافت نشد</p>
        <Link href="/admin/disputes"><Button>بازگشت</Button></Link>
      </div>
    );
  }

  const meta = statusMeta[dispute.status] || { label: dispute.status, variant: "default" as const };
  const isClosed = dispute.status === "closed";

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/admin/disputes" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">جزئیات اختلاف</h1>
          <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Overview */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-center gap-2 flex-wrap mb-3">
            <Badge variant="danger"><AlertTriangle size={12} className="ml-1" />اختلاف</Badge>
            {dispute.requestTitle && (
              <Link href={`/requests/${dispute.requestId}`} className="text-sm text-accent hover:underline">
                {dispute.requestTitle}
              </Link>
            )}
            <span className="text-xs text-text-muted font-mono">{dispute.requestId}</span>
          </div>
          <h2 className="text-xl font-bold mb-2">{dispute.reason}</h2>
          <p className="text-sm text-text-secondary leading-relaxed">{dispute.description}</p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-border">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-danger">
                <AlertTriangle size={18} />
              </div>
              <div>
                <div className="text-xs text-text-muted">ثبت‌کننده</div>
                <div className="text-sm font-medium">
                  {dispute.filedByName || "—"}
                  <span className="text-text-muted text-xs mr-1">
                    ({dispute.filedByRole === "client" ? "مشتری" : "متخصص"})
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-accent">
                <ShieldCheck size={18} />
              </div>
              <div>
                <div className="text-xs text-text-muted">طرفین</div>
                <div className="text-sm font-medium">
                  {dispute.clientName || "—"} / {dispute.specialistName || "—"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-warning">
                <DollarSign size={18} />
              </div>
              <div>
                <div className="text-xs text-text-muted">صندوق امانت</div>
                <div className="text-sm font-medium">
                  {dispute.escrowAmount != null ? formatToman(dispute.escrowAmount) : "—"}
                  <span className="text-text-muted text-xs mr-1">({dispute.escrowStatus || "—"})</span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-[10px] text-text-faint mt-4">
            ثبت: {formatJalaliDate(dispute.createdAt)}
            {dispute.decidedAt && ` • تصمیم: ${formatJalaliDate(dispute.decidedAt)}`}
          </p>
        </div>

        {/* Evidence */}
        {dispute.evidence.length > 0 && (
          <div className="bg-surface border border-border rounded-3xl p-6">
            <h3 className="font-bold text-sm text-text-secondary mb-4">مدارک و شواهد</h3>
            <div className="space-y-2">
              {dispute.evidence.map((item) => (
                <div key={item} className="flex items-center gap-2 bg-bg border border-border rounded-xl px-4 py-3 text-sm">
                  <FileText size={15} className="text-accent" />
                  {item}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Decision */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <h3 className="font-bold text-sm text-text-secondary mb-4">تصمیم داوری</h3>
          {isClosed ? (
            <div className="bg-bg border border-border rounded-2xl p-4 text-sm text-text-secondary">
              <span className="font-medium">نتیجه: </span>
              {dispute.resolution === "release_payment"
                ? "وجه به متخصص آزاد شد"
                : dispute.resolution === "refund_client"
                ? "وجه به مشتری بازگشت داده شد"
                : "پرونده بدون جابجایی وجه بسته شد"}
              {dispute.decision && <p className="text-xs text-text-muted mt-2">{dispute.decision}</p>}
            </div>
          ) : (
            <>
              <Textarea
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
                rows={3}
                placeholder="متن تصمیم داوری..."
              />
              <div className="flex flex-col sm:flex-row gap-2 mt-4">
                <Button variant="success" onClick={() => setConfirm("release")}>
                  <CheckCircle size={15} />
                  آزادسازی وجه متخصص
                </Button>
                <Button variant="danger" onClick={() => setConfirm("refund")}>
                  <RotateCcw size={15} />
                  بازگشت وجه به مشتری
                </Button>
                <Button variant="outline" onClick={() => setConfirm("close")}>
                  <XCircle size={15} />
                  بستن پرونده
                </Button>
              </div>
            </>
          )}
        </div>
      </main>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={handleDecision}
        loading={submitting}
        title={
          confirm === "release"
            ? "آزادسازی وجه متخصص"
            : confirm === "refund"
            ? "بازگشت وجه به مشتری"
            : "بستن پرونده اختلاف"
        }
        description={
          confirm === "release"
            ? "صندوق امانت به وضعیت آزادسازی منتقل می‌شود و تیم مالی تسویه را انجام می‌دهد."
            : confirm === "refund"
            ? "وجه از صندوق امانت برداشته و به مشتری بازگردانده می‌شود (موجودی قفل متخصص کاهش می‌یابد)."
            : "پرونده بدون جابجایی وجه بسته می‌شود."
        }
        confirmText="ثبت تصمیم"
        variant={confirm === "refund" ? "danger" : "warning"}
      />
    </div>
  );
}
