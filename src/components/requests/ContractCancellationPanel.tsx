"use client";

// ─── CONTRACT CANCELLATION PANEL (0138) ─────────────────────────────────────
// Staged cancellation UX for an accepted contract:
//   - pre-start: «درخواست لغو» with a required reason → pending mutual
//     decision (counterpart agrees / rejects; requester may withdraw)
//   - service started: requesting cancellation escalates to a dispute
//   - after the completion declaration (or with a commission obligation)
//     the API refuses and this panel shows the guidance instead of a button
// The full decision history stays visible to both parties.

import { useEffect, useState } from "react";
import { Ban, CheckCircle, Clock, Flag, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

interface CancellationRow {
  id: string;
  requestedByUserId: string;
  requestedByRole: string;
  reason: string;
  status: string;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  pending: { label: "در انتظار تصمیم طرف مقابل", className: "text-warning" },
  withdrawn: { label: "پس گرفته شد", className: "text-text-muted" },
  rejected: { label: "رد شد — قرارداد ادامه دارد", className: "text-text-muted" },
  cancelled: { label: "لغو شد (با توافق طرفین)", className: "text-danger" },
  dispute_escalated: { label: "ارجاع به پرونده اختلاف", className: "text-danger" },
};

export function ContractCancellationPanel({ contractId }: { contractId?: string | null }) {
  const [rows, setRows] = useState<CancellationRow[]>([]);
  const [stage, setStage] = useState<string | null>(null);
  // Identity only drives button visibility; the server re-checks membership.
  const [myUserId] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem("karixo_user");
      return raw ? (JSON.parse(raw) as { id?: string }).id ?? null : null;
    } catch {
      return null;
    }
  });
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!contractId) return;
    let active = true;
    fetch(`/api/contracts/${contractId}/cancellations`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (active && data.success) {
          setRows(data.data.cancellations ?? []);
          setStage(data.data.stage ?? null);
        }
      })
      .catch(() => {
        /* panel stays hidden on transient failure */
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [contractId, reloadKey]);

  if (!contractId || !loaded) return null;

  const pending = rows.find((r) => r.status === "pending");
  const mine = pending?.requestedByUserId === myUserId;
  const canRequest = !pending && (stage === "pre_start" || stage === "in_progress");

  const act = async (path: string, body: Record<string, unknown>, successMessage: string) => {
    setBusy(true);
    playClickTick();
    try {
      const res = await fetch(path, {
        method: path.includes("cancellations/ccx") ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "خطا در ثبت عملیات");
      showToast("success", data.message || successMessage);
      setOpen(false);
      setReason("");
      setReloadKey((k) => k + 1);
    } catch (e) {
      showToast("error", e instanceof Error ? e.message : "خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="surface-card p-5 sm:p-6" aria-label="لغو قرارداد">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-text">
          <Ban size={16} className="text-danger" />
          لغو قرارداد
        </h2>
        {canRequest && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            {stage === "in_progress" ? "درخواست لغو و ارجاع به اختلاف" : "درخواست لغو قرارداد"}
          </Button>
        )}
      </div>

      {pending ? (
        <div className="space-y-3 rounded-xl border border-warning/30 bg-warning/8 p-4">
          <p className="flex items-center gap-2 text-xs font-bold text-warning">
            <Clock size={14} />
            {mine ? "درخواست لغو شما در انتظار تصمیم طرف مقابل است" : "طرف مقابل درخواست لغو این قرارداد را ثبت کرده است"}
          </p>
          <p className="text-xs leading-relaxed text-text-secondary">دلیل: {pending.reason}</p>
          {mine ? (
            <Button variant="outline" size="sm" loading={busy} onClick={() => void act(`/api/contracts/${contractId}/cancellations/${pending.id}`, { action: "withdraw" }, "درخواست لغو پس گرفته شد")}>
              پس‌گرفتن درخواست لغو
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" size="sm" loading={busy} onClick={() => void act(`/api/contracts/${contractId}/cancellations/${pending.id}`, { action: "agree" }, "قرارداد لغو شد")}>
                <CheckCircle size={13} className="ml-1" />
                موافقت با لغو
              </Button>
              <Button variant="outline" size="sm" loading={busy} onClick={() => void act(`/api/contracts/${contractId}/cancellations/${pending.id}`, { action: "reject" }, "درخواست لغو رد شد")}>
                <XCircle size={13} className="ml-1" />
                رد درخواست لغو
              </Button>
            </div>
          )}
        </div>
      ) : stage === "pre_start" ? (
        <p className="text-xs leading-relaxed text-text-muted">
          پیش از شروع خدمت، لغو با ثبت دلیل و توافق طرفین انجام می‌شود. پس از شروع خدمت، لغو یک‌طرفه ممکن نیست و موضوع به پشتیبانی ارجاع می‌گردد.
        </p>
      ) : stage === "in_progress" ? (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-text-muted">
          <Flag size={14} className="mt-0.5 shrink-0 text-warning" />
          خدمت آغاز شده است. ثبت درخواست لغو در این مرحله، موضوع را برای بررسی و تصمیم پشتیبانی به پرونده اختلاف ارجاع می‌دهد.
        </p>
      ) : stage === "post_declaration" ? (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-text-muted">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-success" />
          پایان خدمت اعلام شده است؛ لغو قرارداد در این مرحله ممکن نیست و تعهدات مالی ثبت‌شده به قوت خود باقی است. در صورت نارضایتی، اختلاف را از مسیر ثبت اختلاف پیگیری کنید.
        </p>
      ) : null}

      {rows.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-border pt-3">
          {rows.map((row) => {
            const meta = STATUS_LABELS[row.status] ?? { label: row.status, className: "text-text-muted" };
            return (
              <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className={`font-bold ${meta.className}`}>{meta.label}</span>
                <span className="text-text-faint">{formatJalaliDate(row.createdAt)}</span>
                <span className="w-full text-text-secondary">{row.reason}</span>
                {row.decisionNote && <span className="w-full text-[11px] text-text-faint">{row.decisionNote}</span>}
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="درخواست لغو قرارداد" size="sm">
        <div className="space-y-4 py-2">
          <p className="text-xs leading-relaxed text-text-secondary">
            {stage === "in_progress"
              ? "چون خدمت آغاز شده است، این درخواست مستقیماً به پرونده اختلاف ارجاع می‌شود و پشتیبانی با بررسی شواهد تصمیم می‌گیرد."
              : "دلیل شما برای طرف مقابل ارسال می‌شود و لغو فقط با موافقت او نهایی می‌گردد. تا آن زمان قرارداد به قوت خود باقی است."}
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={4}
            placeholder="دلیل لغو را بنویسید (حداقل ۵ نویسه)..."
            aria-label="دلیل لغو قرارداد"
            className="w-full resize-none rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs text-text outline-none focus:border-accent"
          />
          <div className="flex gap-2">
            <Button
              variant="danger"
              className="flex-1 text-xs font-bold rounded-xl"
              loading={busy}
              disabled={reason.trim().length < 5}
              onClick={() => void act(`/api/contracts/${contractId}/cancellations`, { reason: reason.trim() }, "درخواست لغو ثبت شد")}
            >
              ثبت درخواست لغو
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs rounded-xl" onClick={() => setOpen(false)}>
              انصراف
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
