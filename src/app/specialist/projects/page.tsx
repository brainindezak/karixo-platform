"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  CheckCircle,
  Clock,
  MessageSquare,
  DollarSign,
  Lock,
  Send,
  AlertCircle,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

// ─── KARIXO SPECIALIST ACTIVE PROJECTS ─────────────────────────────────────
// Projects where the specialist's offer was accepted — with the real request
// status from PostgreSQL and lifecycle actions (chat, release request).

interface Project {
  id: string;
  requestId: string;
  price: number;
  estimatedDays: number | null;
  description: string | null;
  status: string;
  createdAt: string;
  requestTitle: string | null;
  requestStatus: string | null;
  categoryName: string | null;
  clientName: string | null;
  // M14.1 timeline anchors.
  requestCreatedAt: string | null;
  paymentPaidAt: string | null;
  updatedAt: string;
}

// M14.1: project lifecycle order for timeline step rendering.
const PROJECT_STEP_ORDER: Record<string, number> = {
  specialist_selected: 1,
  waiting_payment: 2,
  payment_confirmed: 3,
  contact_unlocked: 3,
  service_started: 4,
  service_completed: 5,
  customer_confirmed: 6,
  waiting_settlement: 6,
  settled: 7,
  disputed: 7,
  cancelled: 7,
};

function ProjectTimeline({ project }: { project: Project }) {
  const order = PROJECT_STEP_ORDER[project.requestStatus ?? ""] ?? 0;
  const steps = [
    { label: "ثبت درخواست", done: true, time: project.requestCreatedAt },
    { label: "پذیرش پیشنهاد", done: true, time: project.updatedAt },
    { label: "پرداخت", done: Boolean(project.paymentPaidAt), time: project.paymentPaidAt },
    { label: "شروع کار", done: order >= 4, time: null },
    { label: "تکمیل کار", done: order >= 5, time: null },
    { label: "تایید مشتری", done: order >= 6, time: null },
    { label: "تسویه", done: project.requestStatus === "settled", time: null },
  ];
  return (
    <div className="space-y-2">
      {steps.map((step, i) => (
        <div key={step.label} className="flex items-start gap-3">
          <div className="flex flex-col items-center">
            <div
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                step.done ? "bg-success/20 text-success" : "bg-surface-hover text-text-faint"
              }`}
            >
              {step.done ? <CheckCircle size={11} aria-hidden="true" /> : <span className="text-[9px]">{i + 1}</span>}
            </div>
            {i < steps.length - 1 && (
              <div className={`w-0.5 h-4 ${step.done ? "bg-success/40" : "bg-surface-hover"}`} />
            )}
          </div>
          <div className="text-xs">
            <span className={step.done ? "font-medium" : "text-text-muted"}>{step.label}</span>
            {step.time && <span className="text-text-faint mr-2 font-mono text-[10px]">{formatJalaliDate(step.time)}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

const PROJECT_STATUS_LABELS: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  specialist_selected: { label: "انتخاب شد — در انتظار پرداخت", variant: "warning" },
  waiting_payment: { label: "در انتظار پرداخت مشتری", variant: "warning" },
  payment_confirmed: { label: "پرداخت تایید شد", variant: "info" },
  contact_unlocked: { label: "اطلاعات تماس آزاد شد", variant: "info" },
  service_started: { label: "در حال انجام", variant: "info" },
  service_completed: { label: "تکمیل شد — در انتظار تایید مشتری", variant: "warning" },
  customer_confirmed: { label: "تایید نهایی مشتری", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه مالی", variant: "success" },
  settled: { label: "تسویه شد", variant: "success" },
  disputed: { label: "اختلاف ثبت شد", variant: "danger" },
  cancelled: { label: "لغو شد", variant: "danger" },
};

export default function SpecialistProjectsPage() {
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [releaseTarget, setReleaseTarget] = useState<Project | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<Project | null>(null);
  const [completing, setCompleting] = useState(false);
  const [completionNote, setCompletionNote] = useState("");
  const [activeTab, setActiveTab] = useState(searchParams.get("tab") || "active");

  const loadProjects = () => {
    setLoading(true);
    fetch("/api/offers?status=accepted", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setProjects(d.data.offers || []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    fetch("/api/offers?status=accepted", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setProjects(d.data.offers || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Active = request still in progress; finished = settled/cancelled/disputed.
  const finishedStatuses = ["settled", "cancelled", "disputed"];
  const filtered =
    activeTab === "all"
      ? projects
      : activeTab === "finished"
      ? projects.filter((p) => p.requestStatus && finishedStatuses.includes(p.requestStatus))
      : projects.filter((p) => !p.requestStatus || !finishedStatuses.includes(p.requestStatus));

  const canStart = (p: Project) =>
    ["payment_confirmed", "contact_unlocked"].includes(p.requestStatus ?? "");

  const canComplete = (p: Project) =>
    ["service_started", "contact_unlocked"].includes(p.requestStatus ?? "");

  const canRequestRelease = (p: Project) =>
    ["service_completed", "customer_confirmed"].includes(p.requestStatus ?? "");

  const completeService = async () => {
    if (!completeTarget) return;
    setCompleting(true);
    try {
      const res = await fetch("/api/workflows/request-transition", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          requestId: completeTarget.requestId,
          currentStatus: completeTarget.requestStatus,
          action: "complete_service",
          completionNote: completionNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast("success", data.message || "تکمیل خدمت ثبت شد");
        setCompleteTarget(null);
        setCompletionNote("");
        loadProjects();
      } else {
        showToast("error", data.message || "خطا در ثبت تکمیل");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setCompleting(false);
    }
  };

  const startService = async (project: Project) => {
    try {
      const res = await fetch("/api/workflows/request-transition", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          requestId: project.requestId,
          currentStatus: project.requestStatus,
          action: "start_service",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast("success", data.message || "شروع خدمت ثبت شد");
        loadProjects();
      } else {
        showToast("error", data.message || "خطا در ثبت شروع");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  const requestRelease = async () => {
    if (!releaseTarget) return;
    setReleasing(true);
    try {
      const res = await fetch("/api/specialists/me/escrow-release", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId: releaseTarget.requestId }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "درخواست آزادسازی وجه ثبت شد");
        setReleaseTarget(null);
        loadProjects();
      } else {
        showToast("error", data.message || "خطا در ثبت درخواست");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setReleasing(false);
    }
  };

  const stats = {
    total: projects.length,
    active: projects.filter((p) => !p.requestStatus || !finishedStatuses.includes(p.requestStatus)).length,
    awaitingPayment: projects.filter((p) => ["specialist_selected", "waiting_payment"].includes(p.requestStatus ?? "")).length,
    inProgress: projects.filter((p) => ["payment_confirmed", "contact_unlocked", "service_started"].includes(p.requestStatus ?? "")).length,
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پروژه‌های من</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: "کل پروژه‌ها", value: stats.total.toLocaleString("fa-IR"), color: "text-accent" },
            { label: "پروژه‌های فعال", value: stats.active.toLocaleString("fa-IR"), color: "text-info" },
            { label: "در انتظار پرداخت", value: stats.awaitingPayment.toLocaleString("fa-IR"), color: "text-warning" },
            { label: "در حال انجام", value: stats.inProgress.toLocaleString("fa-IR"), color: "text-success" },
          ].map((s) => (
            <div key={s.label} className="bg-surface border border-border rounded-3xl p-5">
              <div className={`text-lg font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-text-muted mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          {[
            { id: "active", label: "فعال" },
            { id: "finished", label: "پایان‌یافته" },
            { id: "all", label: "همه" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? "bg-accent text-white"
                  : "bg-surface border border-border text-text-secondary hover:text-text"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Briefcase size={40} />}
            title="پروژه‌ای یافت نشد"
            description="هنگامی که پیشنهاد شما پذیرفته شود، پروژه در این بخش نمایش داده می‌شود."
            action={
              <Link href="/specialist/opportunities">
                <Button>مشاهده فرصت‌ها</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((project) => {
              const status = PROJECT_STATUS_LABELS[project.requestStatus ?? ""] || {
                label: project.requestStatus ?? "—",
                variant: "default" as const,
              };
              return (
                <div key={project.id} className="bg-surface border border-border rounded-3xl p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h3 className="font-bold text-sm">{project.requestTitle || "پروژه"}</h3>
                        <Badge variant={status.variant} size="sm">{status.label}</Badge>
                      </div>
                      <p className="text-xs text-text-secondary line-clamp-2 mb-3">{project.description}</p>
                      <div className="flex items-center gap-3 flex-wrap text-xs text-text-muted">
                        {project.categoryName && <Badge variant="info" size="sm">{project.categoryName}</Badge>}
                        <span className="flex items-center gap-1">
                          <DollarSign size={12} />
                          {formatToman(project.price)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          {project.estimatedDays?.toLocaleString("fa-IR")} روز
                        </span>
                        {project.clientName && (
                          <span className="flex items-center gap-1">
                            <CheckCircle size={12} className="text-success" />
                            مشتری: {project.clientName}
                          </span>
                        )}
                        <span>{formatJalaliDate(project.createdAt)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link href={`/specialist/opportunities/${project.requestId}`}>
                        <Button variant="outline" size="sm">
                          مشاهده درخواست
                        </Button>
                      </Link>
                      <Link href="/chat">
                        <Button variant="ghost" size="sm">
                          <MessageSquare size={16} />
                          گفتگو
                        </Button>
                      </Link>
                    </div>
                  </div>
                  {/* M14.1: project timeline + contract placeholder */}
                  <div className="mt-4 pt-4 border-t border-border">
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                      <h4 className="text-xs font-bold text-text-secondary">خط زمانی پروژه</h4>
                      <span className="flex items-center gap-1.5 text-[10px] text-text-muted">
                        <FileText size={11} />
                        قرارداد کاریکسو — پس از تایید پرداخت فعال می‌شود
                      </span>
                    </div>
                    <ProjectTimeline project={project} />
                  </div>
                  {canStart(project) && (
                    <div className="mt-4 pt-4 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 text-xs text-text-secondary">
                        <Clock size={14} className="text-info shrink-0 mt-0.5" />
                        <span>پرداخت انجام شده. شروع کار را ثبت کنید تا مشتری مطلع شود.</span>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => startService(project)}>
                        <Clock size={14} />
                        شروع خدمت
                      </Button>
                    </div>
                  )}
                  {canComplete(project) && (
                    <div className="mt-4 pt-4 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 text-xs text-text-secondary">
                        <CheckCircle size={14} className="text-success shrink-0 mt-0.5" />
                        <span>کار شما به پایان رسیده؟ تکمیل خدمت را ثبت کنید تا مشتری مطلع شود. این عمل برای انواع خدمات حضوری و غیرحضوری یکسان است.</span>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setCompleteTarget(project)}>
                        <CheckCircle size={14} />
                        اعلام تکمیل خدمت
                      </Button>
                    </div>
                  )}
                  {canRequestRelease(project) && (
                    <div className="mt-4 pt-4 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 text-xs text-text-secondary">
                        <AlertCircle size={14} className="text-accent shrink-0 mt-0.5" />
                        <span>پروژه تکمیل شده و منتظر تسویه است. با ثبت درخواست آزادسازی، مبلغ از صندوق امانت به کیف پول شما منتقل می‌شود.</span>
                      </div>
                      <Button size="sm" onClick={() => setReleaseTarget(project)}>
                        <Send size={14} />
                        درخواست تسویه
                      </Button>
                    </div>
                  )}
                  {(project.requestStatus === "waiting_settlement" || project.requestStatus === "settled") && (
                    <div className="mt-4 pt-4 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 text-xs text-text-secondary">
                        {project.requestStatus === "settled" ? (
                          <CheckCircle size={14} className="text-success shrink-0 mt-0.5" />
                        ) : (
                          <Clock size={14} className="text-warning shrink-0 mt-0.5" />
                        )}
                        <span>
                          {project.requestStatus === "settled"
                            ? "وجه این پروژه تسویه شد. وضعیت مالی را در بخش درآمد و تسویه ببینید."
                            : "درخواست تسویه ثبت شده و در انتظار پردازش تیم مالی است."}
                        </span>
                      </div>
                      <Link href="/specialist/earnings">
                        <Button variant="outline" size="sm">
                          <DollarSign size={14} />
                          درآمد و تسویه
                        </Button>
                      </Link>
                    </div>
                  )}
                  {(project.requestStatus === "disputed" || project.requestStatus === "cancelled") && (
                    <div className="mt-4 pt-4 border-t border-border flex items-center gap-2 text-xs text-danger">
                      <Lock size={14} />
                      <span>
                        {project.requestStatus === "disputed"
                          ? "این پروژه در وضعیت اختلاف قرار دارد و تسویه متوقف است."
                          : "این پروژه لغو شده است."}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={completeTarget !== null}
        onClose={() => {
          setCompleteTarget(null);
          setCompletionNote("");
        }}
        title="اعلام تکمیل خدمت"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            لطفا توضیح کوتاهی درباره انجام کار وارد کنید. این یادداشت برای مشتری نمایش داده می‌شود.
          </p>
          <div>
            <label className="block text-xs text-text-muted mb-1.5">یادداشت تکمیل (اختیاری)</label>
            <textarea
              value={completionNote}
              onChange={(e) => setCompletionNote(e.target.value)}
              rows={3}
              placeholder="مثلا: کار با موفقیت انجام شد، تست نهایی انجام گرفت، فاکتور پیوست شد..."
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent resize-none"
            />
          </div>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={completeService} loading={completing}>
              ثبت تکمیل
            </Button>
            <Button variant="secondary" className="flex-1" onClick={() => {
              setCompleteTarget(null);
              setCompletionNote("");
            }}>
              انصراف
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={releaseTarget !== null}
        onClose={() => setReleaseTarget(null)}
        onConfirm={requestRelease}
        loading={releasing}
        title="درخواست آزادسازی وجه"
        description={
          releaseTarget
            ? `مبلغ ${formatToman(releaseTarget.price)} پس از تایید تیم مالی از صندوق امانت به کیف پول شما منتقل می‌شود.`
            : ""
        }
        confirmText="ثبت درخواست"
        variant="success"
      />
    </div>
  );
}
