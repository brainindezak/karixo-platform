"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, CreditCard, Hourglass, Loader2, Lock, ReceiptText, RefreshCw } from "lucide-react";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDateTime } from "@/core/utils/jalali";

type CommissionAttempt = {
  id: string;
  provider: string;
  amountMinor: string;
  currency: string;
  status: string;
  createdAt: string;
  succeededAt: string | null;
};

type CommissionInvoice = {
  id: string;
  invoiceNumber: string;
  contractId: string;
  amountMinor: string;
  currency: string;
  issuedAt: string;
  dueAt: string;
  graceUntil: string | null;
  status: string;
  paidAt: string | null;
  attempts: CommissionAttempt[];
};

function formatToman(amountMinor: string): string {
  return Number(amountMinor).toLocaleString("fa-IR");
}

function makeIdempotencyKey(invoiceId: string, suffix = ""): string {
  return `cmpay_${invoiceId.replace(/-/g, "").slice(0, 16)}_${Date.now()}${suffix}`;
}

async function postCommissionPayment(invoiceId: string, key: string) {
  const res = await fetch("/api/specialists/me/commission-invoices", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ invoiceId, idempotencyKey: key }),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

const STATUS_LABEL: Record<string, string> = {
  issued: "در انتظار پرداخت",
  overdue: "پرداخت معوق",
  paid: "پرداخت شده",
  voided: "ابطال شده",
};

const ATTEMPT_LABEL: Record<string, string> = {
  created: "ایجاد شده",
  redirected: "در انتظار پرداخت در درگاه",
  callback_received: "بازگشت از درگاه",
  verifying: "در حال تأیید پرداخت",
  succeeded: "پرداخت موفق",
  failed: "ناموفق",
  unknown: "نتیجه نامشخص — در حال بررسی",
  reconciliation_required: "نیازمند بررسی پشتیبانی",
};

function latestAttempt(invoice: CommissionInvoice): CommissionAttempt | undefined {
  return invoice.attempts[invoice.attempts.length - 1];
}

function CommissionPageInner() {
  const searchParams = useSearchParams();
  const paymentResult = searchParams.get("payment");
  const invoiceIdParam = searchParams.get("invoiceId");
  const autoPayStartedRef = useRef<string | null>(null);
  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uncertainByInvoice, setUncertainByInvoice] = useState<Record<string, string>>({});
  const [payingId, setPayingId] = useState<string | null>(null);
  const [idempotencyKeys, setIdempotencyKeys] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/specialists/me/commission-invoices", { headers: { ...authHeaders() } });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.message || "خطا در دریافت صورتحساب‌های کمیسیون");
        return;
      }
      setInvoices(Array.isArray(data.data) ? data.data : []);
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
  useEffect(() => { void load(); }, [load]);

  const payInvoice = async (invoice: CommissionInvoice) => {
    setPayingId(invoice.id);
    setError(null);
    try {
      const existingKey = idempotencyKeys[invoice.id];
      const firstKey = existingKey ?? makeIdempotencyKey(invoice.id);
      if (!existingKey) {
        setIdempotencyKeys((prev) => ({ ...prev, [invoice.id]: firstKey }));
      }
      const first = await postCommissionPayment(invoice.id, firstKey);
      // A terminally failed attempt needs a fresh idempotency key (safe retry).
      const needsNewKey = !first.ok && first.data?.data?.errorCode === "attempt_failed_retry_with_new_key";
      const secondKey = needsNewKey ? makeIdempotencyKey(invoice.id, "_r") : null;
      if (secondKey) {
        setIdempotencyKeys((prev) => ({ ...prev, [invoice.id]: secondKey }));
      }
      const outcome = secondKey ? await postCommissionPayment(invoice.id, secondKey) : first;
      const { ok: resOk, data } = outcome;

      // Uncertain gateway outcome (timeout/lost response): the attempt is
      // preserved for reconciliation. Offer the persisted gateway link when
      // one exists; otherwise the invoice stays visibly "under review" and a
      // fresh payment must NOT be started (duplicate-charge guard).
      if (data?.error === "PAYMENT_UNCERTAIN") {
        const redirectUrl: string | undefined = data.data?.redirectUrl;
        if (redirectUrl) {
          window.location.assign(redirectUrl);
          return;
        }
        setUncertainByInvoice((prev) => ({
          ...prev,
          [invoice.id]: "نتیجه پرداخت در درگاه نامشخص است و در حال بررسی است؛ تا تعیین تکلیف، پرداخت دیگری انجام ندهید. بدهی شما بدون تغییر باقی مانده است.",
        }));
        void load();
        return;
      }
      if (!resOk || !data?.success) {
        setError(data?.message || "ایجاد پرداخت ناموفق بود؛ بدون تغییر وضعیت بدهی دوباره تلاش کنید");
        return;
      }
      const redirectUrl: string | undefined = data.data?.redirectUrl;
      if (redirectUrl) {
        window.location.assign(redirectUrl);
        return;
      }
      setError("نشانی درگاه پرداخت دریافت نشد");
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setPayingId(null);
    }
  };

  // Arriving here right after «تأیید پایان خدمت» (?invoiceId=…) starts the
  // gateway payment immediately: the declaration issued the invoice and the
  // site-wide lock funnels every other page back to this one, so there is no
  // path that skips paying. The ref guard fires the auto-start exactly once
  // per invoice; the manual button stays as the retry/fallback path.
  useEffect(() => {
    if (!invoiceIdParam || loading || autoPayStartedRef.current === invoiceIdParam) return;
    const target = invoices.find((inv) => inv.id === invoiceIdParam);
    if (!target || (target.status !== "issued" && target.status !== "overdue")) return;
    autoPayStartedRef.current = invoiceIdParam;
    // payInvoice identity changes per render by design; the ref guard above
    // is the single-fire mechanism, so it is intentionally not a dependency.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot gateway start on arrival
    void payInvoice(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payInvoice intentionally excluded; the ref guard is the single-fire mechanism
  }, [invoiceIdParam, invoices, loading]);

  return (
    <AppPage>
      <PageHeader
        title="کمیسیون کاریکسو"
        description="کمیسیون هر پروژه هنگام «تأیید پایان خدمت» توسط متخصص صادر می‌شود. تا پرداخت آن، دسترسی شما به صفحات سایت محدود است و فقط همین صفحه در دسترس می‌ماند. مبلغ خدمت مستقیماً بین شما و مشتری جابه‌جا می‌شود و کاریکسو آن را دریافت نمی‌کند."
      />

      {paymentResult === "success" && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-green-500/40 bg-green-500/10 p-4 text-sm text-green-300">
          <CheckCircle2 className="mt-0.5 shrink-0" size={18} />
          <span>پرداخت کمیسیون با موفقیت تأیید شد و محدودیت حساب برداشته شد. <Link href="/specialist/dashboard" className="underline">بازگشت به میز کار</Link></span>
        </div>
      )}
      {paymentResult === "pending" && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          <Hourglass className="mt-0.5 shrink-0" size={18} />
          <span>نتیجه پرداخت هنوز از درگاه تأیید نهایی نشده است؛ پس از بررسی درگاه اطلاع‌رسانی می‌شود. تا تأیید قطعی، محدودیت حساب باقی می‌ماند.</span>
        </div>
      )}
      {paymentResult === "failed" && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <span>پرداخت انجام نشد یا تأیید نشد. می‌توانید دوباره تلاش کنید.</span>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-text-secondary">
          <Loader2 className="animate-spin" size={20} />
          <span>در حال بارگذاری…</span>
        </div>
      ) : invoices.length === 0 ? (
        <div className="surface-card p-6 text-center text-sm text-text-secondary">
          <ReceiptText className="mx-auto mb-3" size={28} />
          <p>صورتحساب کمیسیونی برای شما صادر نشده است.</p>
          <p className="mt-2">پس از تکمیل پروژه و تأیید پایان خدمت، کمیسیون (در صورت مشمول بودن) اینجا نمایش داده می‌شود.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((invoice) => {
            const payable = invoice.status === "issued" || invoice.status === "overdue";
            const last = latestAttempt(invoice);
            const uncertain = Boolean(last && ["unknown", "reconciliation_required"].includes(last.status)) || Boolean(uncertainByInvoice[invoice.id]);
            const hasLiveAttempt = uncertain || Boolean(last && ["created", "redirected", "callback_received", "verifying"].includes(last.status));
            const paid = invoice.status === "paid";
            return (
              <section key={invoice.id} className="surface-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <ReceiptText size={18} />
                    <span>صورتحساب کمیسیون {invoice.invoiceNumber}</span>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      paid
                        ? "bg-green-500/15 text-green-300"
                        : invoice.status === "voided"
                          ? "bg-zinc-500/15 text-zinc-300"
                          : "bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {STATUS_LABEL[invoice.status] ?? invoice.status}
                  </span>
                </div>

                <div className="rounded-xl bg-bg-secondary/60 p-4 text-center">
                  <div className="text-xs text-text-secondary">مبلغ کمیسیون</div>
                  <div className="mt-1 text-2xl font-extrabold">{formatToman(invoice.amountMinor)} <span className="text-sm font-bold">تومان</span></div>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-text-secondary">شماره صورتحساب</dt>
                    <dd className="font-bold">{invoice.invoiceNumber}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">تاریخ صدور</dt>
                    <dd>{formatJalaliDateTime(invoice.issuedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">مهلت پرداخت</dt>
                    <dd>{formatJalaliDateTime(invoice.dueAt)}</dd>
                  </div>
                </dl>

                {last && (
                  <p className={`flex items-center gap-2 rounded-lg p-3 text-xs ${
                    last.status === "succeeded" || paid
                      ? "bg-green-500/10 text-green-200"
                      : ["unknown", "reconciliation_required"].includes(last.status)
                        ? "bg-amber-500/10 text-amber-100"
                        : "bg-bg-secondary/60 text-text-secondary"
                  }`}>
                    {last.status === "succeeded" || paid
                      ? <CheckCircle2 className="shrink-0" size={14} />
                      : ["unknown", "reconciliation_required"].includes(last.status)
                        ? <Hourglass className="shrink-0" size={14} />
                        : <CreditCard className="shrink-0" size={14} />}
                    <span>
                      آخرین تلاش پرداخت: {ATTEMPT_LABEL[last.status] ?? last.status}
                      {last.provider === "zibal" ? " (درگاه زیبال)" : ""}
                    </span>
                  </p>
                )}

                {payable && uncertain && (
                  <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-100">
                    <Hourglass className="mt-0.5 shrink-0" size={14} />
                    <span>{uncertainByInvoice[invoice.id] ?? "نتیجه آخرین پرداخت در درگاه نامشخص است و در حال بررسی است؛ تا تعیین تکلیف، پرداخت دیگری انجام ندهید. بدهی شما بدون تغییر باقی مانده است."}</span>
                  </p>
                )}

                {payable && (
                  <>
                    <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-100">
                      <Lock className="mt-0.5 shrink-0" size={14} />
                      <span>تا پرداخت این کمیسیون، دسترسی شما به صفحات سایت محدود است و فقط همین صفحه در دسترس شماست؛ پس از پرداخت موفق، محدودیت بلافاصله برداشته می‌شود.</span>
                    </p>
                    {uncertain ? (
                      <button
                        type="button"
                        onClick={() => void load()}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/50 px-5 py-3 text-sm font-bold text-amber-200 sm:w-auto"
                      >
                        <RefreshCw size={16} />
                        بررسی دوباره وضعیت
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void payInvoice(invoice)}
                        disabled={payingId === invoice.id}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white disabled:opacity-60 sm:w-auto"
                      >
                        {payingId === invoice.id ? <Loader2 className="animate-spin" size={18} /> : <CreditCard size={18} />}
                        {hasLiveAttempt ? "ادامه پرداخت در درگاه بانکی" : "پرداخت کمیسیون از درگاه بانکی"}
                      </button>
                    )}
                  </>
                )}
                {paid && invoice.paidAt && (
                  <p className="flex items-center gap-2 text-xs text-green-300">
                    <CheckCircle2 size={14} />
                    پرداخت قطعی ثبت شد: {formatJalaliDateTime(invoice.paidAt)}
                  </p>
                )}
                {invoice.attempts.length > 0 && (
                  <details className="text-xs text-text-secondary">
                    <summary className="cursor-pointer">تلاش‌های پرداخت ({invoice.attempts.length})</summary>
                    <ul className="mt-2 space-y-1">
                      {invoice.attempts.map((attempt) => (
                        <li key={attempt.id}>
                          {formatJalaliDateTime(attempt.createdAt)} — {ATTEMPT_LABEL[attempt.status] ?? attempt.status}{attempt.provider === "zibal" ? " (درگاه زیبال)" : ""}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            );
          })}
{/* No support-page link here: while locked, this payment page is the only
              reachable page by design. */}
        </div>
      )}
    </AppPage>
  );
}

export default function CommissionPage() {
  return (
    <Suspense fallback={null}>
      <CommissionPageInner />
    </Suspense>
  );
}
