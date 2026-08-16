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
  CheckCircle2,
  ShieldCheck,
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
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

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
  requestCreatedAt: string | null;
  paymentPaidAt: string | null;
  updatedAt: string;
}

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
    { label: "پرداخت در امانت", done: Boolean(project.paymentPaidAt), time: project.paymentPaidAt },
    { label: "شروع خدمت", done: order >= 4, time: null },
    { label: "تکمیل خدمت", done: order >= 5, time: null },
    { label: "تایید مشتری", done: order >= 6, time: null },
    { label: "تسویه نهایی", done: project.requestStatus === "settled", time: null },
  ];
  return (
    <div className="space-y-2">
      {steps.map((step, i) => (
        <div key={step.label} className="flex items-start gap-3">
          <div className="flex flex-col items-center">
            <div
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                step.done ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-600"
              }`}
            >
              {step.done ? <CheckCircle size={11} aria-hidden="true" /> : <span className="text-[9px]">{i + 1}</span>}
            </div>
            {i < steps.length - 1 && (
              <div className={`w-0.5 h-4 ${step.done ? "bg-emerald-500/40" : "bg-zinc-800"}`} />
            )}
          </div>
          <div className="text-xs">
            <span className={step.done ? "font-medium text-zinc-200" : "text-zinc-500"}>{step.label}</span>
            {step.time && <span className="text-zinc-500 mr-2 text-[10px]">{formatJalaliDate(step.time)}</span>}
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
    playClickTick();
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
    playClickTick();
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
    playClickTick();
    try {
      const res = await fetch("/api/specialists/me/escrow-release", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId: releaseTarget.requestId }),
      });
      const data = await res.json();
      if (res.ok) {
        playEscrowTick();
        showToast("success", data.message || "درخواست تسویه ثبت شد");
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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <ToastContainer />
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Briefcase size={16} className="text-cyan-400" />
            <span>پروژه‌های فعال من</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "کل پروژه‌ها", value: stats.total.toLocaleString("fa-IR"), color: "text-blue-400" },
            { label: "پروژه‌های فعال", value: stats.active.toLocaleString("fa-IR"), color: "text-cyan-400" },
            { label: "در انتظار پرداخت", value: stats.awaitingPayment.toLocaleString("fa-IR"), color: "text-amber-400" },
            { label: "در حال اجرا", value: stats.inProgress.toLocaleString("fa-IR"), color: "text-emerald-400" },
          ].map((s) => (
            <div key={s.label} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 card-lift">
              <div className={`text-base font-bold ${s.color}`}>{s.value}</div>
              <div className="text-[10px] text-zinc-400 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          {[
            { id: "active", label: "پروژه‌های فعال" },
            { id: "finished", label: "تکمیل و تسویه شده" },
            { id: "all", label: "همه پروژه‌ها" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                playClickTick();
                setActiveTab(tab.id);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === tab.id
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
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState
              icon={<Briefcase size={36} className="text-zinc-600" />}
              title="پروژه‌ای در این وضعیت یافت نشد"
              description="هنگامی که پیشنهاد شما توسط کارفرما پذیرفته شود، پروژه در این بخش فعال خواهد شد."
              action={
                <Link href="/specialist/opportunities">
                  <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">مشاهده فرصت‌ها</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((project) => {
              const status = PROJECT_STATUS_LABELS[project.requestStatus ?? ""] || {
                label: project.requestStatus ?? "—",
                variant: "default" as const,
              };
              return (
                <div key={project.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 card-lift">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap text-xs">
                        <h3 className="font-bold text-sm text-white">{project.requestTitle || "پروژه"}</h3>
                        <Badge variant={status.variant} size="sm">{status.label}</Badge>
                      </div>
                      <p className="text-xs text-zinc-300 line-clamp-2 mb-3">{project.description}</p>
                      <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-400">
                        {project.categoryName && <Badge variant="info" size="sm">{project.categoryName}</Badge>}
                        <span className="text-emerald-400 font-bold">{formatToman(project.price)}</span>
                        <span>{project.estimatedDays?.toLocaleString("fa-IR")} روز کاری</span>
                        {project.clientName && (
                          <span className="text-emerald-400">کارفرما: {project.clientName}</span>
                        )}
                        <span className="text-zinc-500">{formatJalaliDate(project.createdAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link href={`/specialist/opportunities/${project.requestId}`}>
                        <Button variant="outline" size="sm" className="text-xs border-zinc-800">
                          مشاهده جزئیات
                        </Button>
                      </Link>
                      <Link href="/chat">
                        <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold">
                          <MessageSquare size={13} className="ml-1" />
                          گفتگو
                        </Button>
                      </Link>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-zinc-800/80">
                    <div className="flex items-center justify-between mb-3 text-xs text-zinc-400">
                      <h4 className="font-bold text-zinc-200">خط زمانی وضعیت پروژه</h4>
                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                        <ShieldCheck size={13} />
                        تضمین مالی ۱۰۰٪ Escrow
                      </span>
                    </div>
                    <ProjectTimeline project={project} />
                  </div>

                  {canStart(project) && (
                    <div className="mt-4 pt-4 border-t border-zinc-800/80 flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-xs text-zinc-300">پرداخت انجام شده است. شروع خدمت را اعلام کنید:</span>
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold" onClick={() => startService(project)}>
                        <Clock size={13} className="ml-1" />
                        ثبت شروع خدمت
                      </Button>
                    </div>
                  )}

                  {canComplete(project) && (
                    <div className="mt-4 pt-4 border-t border-zinc-800/80 flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-xs text-zinc-300">کار شما به پایان رسیده است؟</span>
                      <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-xs font-bold" onClick={() => setCompleteTarget(project)}>
                        <CheckCircle size={13} className="ml-1" />
                        اعلام اتمام و تکمیل کار
                      </Button>
                    </div>
                  )}

                  {canRequestRelease(project) && (
                    <div className="mt-4 pt-4 border-t border-zinc-800/80 flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-xs text-zinc-300">پروژه به پایان رسیده و منتظر تسویه است:</span>
                      <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-xs font-bold" onClick={() => setReleaseTarget(project)}>
                        <Send size={13} className="ml-1" />
                        ثبت درخواست تسویه و آزادسازی
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      <Modal
        open={completeTarget !== null}
        onClose={() => {
          setCompleteTarget(null);
          setCompletionNote("");
        }}
        title="اعلام تکمیل خدمت"
        size="sm"
      >
        <div className="space-y-4 py-2">
          <p className="text-xs text-zinc-300 leading-relaxed">
            لطفاً یادداشت کوتاهی درباره انجام کار بنویسید (برای کارفرما ارسال می‌شود):
          </p>
          <textarea
            value={completionNote}
            onChange={(e) => setCompletionNote(e.target.value)}
            rows={3}
            placeholder="شرح تکمیل..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-blue-500 resize-none"
          aria-label="شرح تکمیل" />
          <div className="flex gap-2">
            <Button className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-xs font-bold" onClick={completeService} loading={completing}>
              ثبت تکمیل
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs" onClick={() => setCompleteTarget(null)}>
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
        title="درخواست آزادسازی وجه از امانت"
        description={
          releaseTarget
            ? `مبلغ ${formatToman(releaseTarget.price)} پس از تایید به موجودی قابل برداشت شما منتقل خواهد شد.`
            : ""
        }
        confirmText="ثبت درخواست تسویه"
        variant="success"
      />
    </div>
  );
}
