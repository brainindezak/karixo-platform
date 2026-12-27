"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Gift,
  ReceiptText,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

interface CommissionInvoice {
  id: string;
  contractId: string;
  requestTitle: string | null;
  customerName: string | null;
  serviceAmountMinor: string;
  amountMinor: string;
  currency: string;
  status: string;
  issuedAt: string;
  dueAt: string;
  paidAt: string | null;
  voidedAt: string | null;
}

interface Redemption {
  contractId: string;
  requestTitle: string | null;
  customerName: string | null;
  finalAmountMinor: string;
  currency: string;
  redeemedAt: string;
}

type BenefitState = "consumed" | "eligible_snapshot" | "available" | "inactive";

interface FirstContractBenefit {
  benefit: {
    state: BenefitState;
    remaining: number;
    campaignActive: boolean;
  };
  futureCommissionPolicy: { rateType: "percentage" | "fixed"; rateValue: number; currency: string } | null;
}

const INVOICE_STATUS_META: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  issued: { label: "در انتظار پرداخت", variant: "warning" },
  overdue: { label: "پرداخت نشده", variant: "danger" },
  paid: { label: "پرداخت شده", variant: "success" },
  voided: { label: "باطل‌شده", variant: "default" },
};

/** Invoice amounts are minor units of the frozen contract currency (TOMAN). */
function money(amountMinor: string, currency: string): string {
  const value = Number(amountMinor);
  if (!Number.isFinite(value)) return "۰ تومان";
  return formatToman(currency === "IRR" ? Math.round(value / 10) : value);
}

const BENEFIT_META: Record<BenefitState, { label: string; text: string; variant: "success" | "info" | "default" }> = {
  consumed: {
    label: "مصرف شده است",
    text: "کمیسیون اولین پروژه تکمیل‌شده شما بخشیده شده است. جزئیات آن در سابقه زیر آمده است.",
    variant: "success",
  },
  eligible_snapshot: {
    label: "در صف معافیت",
    text: "اولین پروژه شما مشمول معافیت کمیسیون است و پس از تکمیل پروژه، بدون صورتحساب کمیسیون ثبت می‌شود.",
    variant: "info",
  },
  available: {
    label: "آزاد است",
    text: "اولین پروژه‌ای که تکمیل کنید، بدون کمیسیون خواهد بود؛ نیازی به پرداخت کمیسیون برای آن نیست.",
    variant: "info",
  },
  inactive: {
    label: "فعال نیست",
    text: "کمپین معافیت اولین پروژه در حال حاضر فعال نیست؛ کمیسیون همه قراردادها طبق نرخ ثابت‌شده پرداخت می‌شود.",
    variant: "default",
  },
};

export default function EarningsPage() {
  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [redemption, setRedemption] = useState<Redemption | null>(null);
  const [benefit, setBenefit] = useState<FirstContractBenefit | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/specialists/me/commission-invoices", { headers: authHeaders(), cache: "no-store" }).then((r) => r.json()),
      fetch("/api/specialists/me/first-contract-benefit", { headers: authHeaders(), cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([invoiceData, benefitData]) => {
        if (cancelled) return;
        if (invoiceData.success) {
          setInvoices(invoiceData.data || []);
          setRedemption(invoiceData.redemption ?? null);
        }
        if (benefitData.success) setBenefit(benefitData.data as FirstContractBenefit);
        if (!invoiceData.success && !benefitData.success) setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const unpaid = invoices.filter((i) => i.status === "issued" || i.status === "overdue");
  const unpaidTotal = unpaid.reduce((sum, i) => sum + Number(i.amountMinor || 0), 0);
  const paidTotal = invoices
    .filter((i) => i.status === "paid")
    .reduce((sum, i) => sum + Number(i.amountMinor || 0), 0);
  const benefitMeta = benefit ? BENEFIT_META[benefit.benefit.state] : null;
  const hasHistory = invoices.length > 0 || redemption !== null;

  return (
    <AppPage maxWidth="5xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="کمیسیون‌ها و صورتحساب‌ها"
        />

        <p className="rounded-2xl border border-border bg-surface-muted p-4 text-xs leading-6 text-text-secondary">
          مبلغ خدمت را مستقیم از مشتری دریافت می‌کنید و کاریکسو این مبلغ را نگه نمی‌دارد.
          کمیسیون کاریکسو طبق نرخ ثابت‌شده هر قرارداد، پس از تکمیل پروژه جدا صورتحساب می‌شود و
          برای پرداخت آن از دکمه «پرداخت کمیسیون» استفاده کنید. اولین پروژه تکمیل‌شده هر متخصص از
          کمیسیون معاف است.
          {benefit?.futureCommissionPolicy && (
            <>
              {" "}نرخ فعلی کمیسیون:{" "}
              {benefit.futureCommissionPolicy.rateType === "percentage"
                ? `${benefit.futureCommissionPolicy.rateValue.toLocaleString("fa-IR")}٪ از مبلغ قرارداد`
                : `${money(String(benefit.futureCommissionPolicy.rateValue), benefit.futureCommissionPolicy.currency)} برای هر قرارداد`}
              {benefit.futureCommissionPolicy.rateType === "percentage" ? " (نرخ هر قرارداد هنگام پذیرش ثابت می‌شود)." : "."}
            </>
          )}
        </p>

        {loading ? (
          <div className="space-y-3">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : failed ? (
          <div className="surface-card p-8 text-center text-xs text-text-muted">
            اطلاعات کمیسیون در دسترس نیست. چند لحظه دیگر دوباره تلاش کنید.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className={`surface-card p-5 ${unpaidTotal > 0 ? "border-warning/40" : ""}`}>
                <div className="mb-2 flex items-center gap-2 text-warning">
                  <Clock size={18} aria-hidden="true" />
                  <span className="text-xs font-bold">کمیسیون پرداخت‌نشده</span>
                </div>
                <div className="num-tabular text-xl font-bold text-text">{formatToman(unpaidTotal)}</div>
                <p className="mt-1.5 text-[11px] leading-5 text-text-muted">
                  {unpaid.length > 0
                    ? `${unpaid.length.toLocaleString("fa-IR")} صورتحساب در انتظار پرداخت است. تا پرداخت، محدودیت حساب اعمال می‌شود.`
                    : "بدهی بازی وجود ندارد."}
                </p>
                {unpaid.length === 1 && (
                  <Link href={`/specialist/commission?invoiceId=${encodeURIComponent(unpaid[0].id)}`} className="mt-3 inline-block">
                    <Button size="sm">پرداخت کمیسیون</Button>
                  </Link>
                )}
                {unpaid.length > 1 && (
                  <Link href="/specialist/commission" className="mt-3 inline-block">
                    <Button size="sm">مشاهده و پرداخت کمیسیون‌ها</Button>
                  </Link>
                )}
              </div>

              <div className="surface-card p-5">
                <div className="mb-2 flex items-center gap-2 text-success">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span className="text-xs font-bold">کمیسیون پرداخت‌شده</span>
                </div>
                <div className="num-tabular text-xl font-bold text-text">{formatToman(paidTotal)}</div>
                <p className="mt-1.5 text-[11px] leading-5 text-text-muted">
                  مجموع کمیسیون‌هایی که پرداخت کرده‌اید.
                </p>
              </div>

              <div className="surface-card p-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-accent">
                    <Gift size={18} aria-hidden="true" />
                    <span className="text-xs font-bold">معافیت اولین پروژه</span>
                  </span>
                  {benefitMeta && (
                    <Badge variant={benefitMeta.variant} size="sm">{benefitMeta.label}</Badge>
                  )}
                </div>
                <p className="text-[11px] leading-5 text-text-muted">
                  {benefitMeta?.text ?? "وضعیت سهمیه در دسترس نیست."}
                </p>
              </div>
            </div>

            <section className="space-y-3" aria-labelledby="commission-history-title">
              <h2 id="commission-history-title" className="text-sm font-bold text-text">
                سابقه قراردادها و کمیسیون
              </h2>
              {!hasHistory ? (
                <div className="surface-card">
                  <EmptyState
                    icon={<ReceiptText size={32} />}
                    title="هنوز قراردادی تکمیل نشده است"
                    description="پس از تکمیل اولین پروژه، نتیجه کمیسیون آن اینجا ثبت می‌شود: اولین پروژه بدون کمیسیون و پروژه‌های بعدی با صورتحساب کمیسیون."
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {redemption && (
                    <div className="surface-card flex flex-wrap items-center justify-between gap-3 border-success/30 p-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-text">{redemption.requestTitle || "اولین پروژه تکمیل‌شده"}</span>
                          <Badge variant="success" size="sm">بدون کمیسیون — معافیت اولین پروژه</Badge>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-muted">
                          {redemption.customerName && <span>کارفرما: {redemption.customerName}</span>}
                          <span>مبلغ قرارداد: {money(redemption.finalAmountMinor, redemption.currency)}</span>
                          <span>کمیسیون: ۰ تومان</span>
                          <span>{formatJalaliDate(redemption.redeemedAt)}</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {invoices.map((invoice) => {
                    const meta = INVOICE_STATUS_META[invoice.status] ?? { label: "نامشخص", variant: "default" as const };
                    const isUnpaid = invoice.status === "issued" || invoice.status === "overdue";
                    return (
                      <div
                        key={invoice.id}
                        className={`surface-card flex flex-wrap items-center justify-between gap-3 p-4 ${invoice.status === "voided" ? "opacity-70" : ""}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-text">{invoice.requestTitle || "قرارداد تکمیل‌شده"}</span>
                            <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-muted">
                            {invoice.customerName && <span>کارفرما: {invoice.customerName}</span>}
                            <span>مبلغ قرارداد: {money(invoice.serviceAmountMinor, invoice.currency)}</span>
                            <span>
                              {invoice.status === "paid" && invoice.paidAt
                                ? `پرداخت در ${formatJalaliDate(invoice.paidAt)}`
                                : isUnpaid
                                  ? `سررسید: ${formatJalaliDate(invoice.dueAt)}`
                                  : formatJalaliDate(invoice.issuedAt)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-left">
                            <div className="num-tabular text-sm font-bold text-text">{money(invoice.amountMinor, invoice.currency)}</div>
                            <div className="text-[10px] text-text-muted">کمیسیون</div>
                          </div>
                          {isUnpaid && (
                            <Link href={`/specialist/commission?invoiceId=${encodeURIComponent(invoice.id)}`}>
                              <Button size="sm">پرداخت کمیسیون</Button>
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppPage>
  );
}
