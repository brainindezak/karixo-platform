"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, CreditCard, Hourglass, Loader2, ReceiptText } from "lucide-react";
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
  return { ok: res.ok, data };
}

const STATUS_LABEL: Record<string, string> = {
  issued: "در انتظار پرداخت",
  overdue: "پرداخت معوق",
  paid: "پرداخت شده",
  voided: "ابطال شده",
};

function CommissionPageInner() {
  const searchParams = useSearchParams();
  const paymentResult = searchParams.get("payment");
  const invoiceIdParam = searchParams.get("invoiceId");
  const autoPayStartedRef = useRef<string | null>(null);
  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
        title="کمیسیون کاریخو"
        description="کمیسیون هر پروژه هنگام «تأیید پایان خدمت» توسط متخصص صادر می‌شود و تا پرداخت آن، دسترسی شما به صفحات سایت محدود است و فقط همین صفحه در دسترس می‌ماند. مبلغ خدمت مستقیماً بین شما و مشتری جابه‌جا می‌شود و کاریخو آن را دریافت نمی‌کند."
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
            return (
              <section key={invoice.id} className="surface-card space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <ReceiptText size={18} />
                    <span>صورتحساب کمیسیون {invoice.invoiceNumber}</span>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      invoice.status === "paid"
                        ? "bg-green-500/15 text-green-300"
                        : invoice.status === "voided"
                          ? "bg-zinc-500/15 text-zinc-300"
                          : "bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {STATUS_LABEL[invoice.status] ?? invoice.status}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-text-secondary">مبلغ کمیسیون</dt>
                    <dd className="font-bold">{formatToman(invoice.amountMinor)} تومان</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">تاریخ صدور</dt>
                    <dd>{formatJalaliDateTime(invoice.issuedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">مهلت پرداخت</dt>
                    <dd>{formatJalaliDateTime(invoice.dueAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">قرارداد</dt>
                    <dd className="truncate" title={invoice.contractId}>{invoice.contractId}</dd>
                  </div>
                </dl>
                {payable && (
                  <>
                    <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-100">
                      <AlertTriangle className="mt-0.5 shrink-0" size={14} />
                      <span>تا پرداخت این کمیسیون، دسترسی شما به صفحات سایت محدود است و فقط همین صفحه در دسترس شماست؛ پس از پرداخت موفق، محدودیت بلافاصله برداشته می‌شود.</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => void payInvoice(invoice)}
                      disabled={payingId === invoice.id}
                      className="flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {payingId === invoice.id ? <Loader2 className="animate-spin" size={18} /> : <CreditCard size={18} />}
                      پرداخت کمیسیون از درگاه بانکی
                    </button>
                  </>
                )}
                {invoice.status === "paid" && invoice.paidAt && (
                  <p className="text-xs text-text-secondary">پرداخت قطعی ثبت شد: {formatJalaliDateTime(invoice.paidAt)}</p>
                )}
                {invoice.attempts.length > 0 && (
                  <details className="text-xs text-text-secondary">
                    <summary className="cursor-pointer">تلاش‌های پرداخت ({invoice.attempts.length})</summary>
                    <ul className="mt-2 space-y-1">
                      {invoice.attempts.map((attempt) => (
                        <li key={attempt.id}>
                          {formatJalaliDateTime(attempt.createdAt)} — {attempt.status} ({attempt.provider})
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
