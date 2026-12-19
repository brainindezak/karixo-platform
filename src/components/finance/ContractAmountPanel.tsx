"use client";

import { useCallback, useEffect, useState } from "react";
import { authHeaders } from "@/components/auth/session";
import { Button } from "@/components/ui/Button";
import { showToast } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";

export type ContractParticipantRole = "client" | "specialist";
type PricingModel = "fixed" | "estimate" | "variable" | "hourly" | "milestone" | "inspection";
type AmountKind = "estimate" | "final";
type ServiceOutcome = "planned" | "completed" | "partial" | "cancelled";

interface FirstContractCommissionBenefit {
  eligibleAtCreation: boolean;
  snapshotReason: string;
  policyVersion: number | null;
  snapshottedAt: string;
  consumed: boolean;
  finalAmountMinor: string | null;
  currency: string | null;
  redeemedAt: string | null;
}

interface AmountVersion {
  id: string;
  revision: number;
  pricingModel: PricingModel;
  amountKind: AmountKind;
  amountMinor: string;
  currency: string;
  budgetCapMinor: string | null;
  visitFeeMinor: string;
  visitFeeTreatment: "included" | "additional" | "waived";
  serviceOutcome: ServiceOutcome;
  pricingDetails: Record<string, unknown>;
  status: string;
  customerApprovedAt: string | null;
  specialistApprovedAt: string | null;
  decisionReason: string | null;
  createdAt: string;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "در انتظار تصمیم هر دو طرف",
  approved: "با تأیید هر دو طرف نهایی شد",
  rejected: "رد شده",
  disputed: "در اختلاف؛ صدور صورتحساب متوقف است",
  superseded: "با پیشنهاد تازه جایگزین شد",
};

const MODEL_LABEL: Record<PricingModel, string> = {
  fixed: "مقطوع",
  estimate: "برآورد",
  variable: "متغیر / ریزاقلام",
  hourly: "ساعتی",
  milestone: "مرحله‌ای",
  inspection: "بازدید / کارشناسی",
};

export function ContractAmountPanel({ contractId, currency, participantRole }: { contractId: string; currency: "TOMAN" | "IRR"; participantRole: ContractParticipantRole }) {
  const [versions, setVersions] = useState<AmountVersion[]>([]);
  const [commissionBenefit, setCommissionBenefit] = useState<FirstContractCommissionBenefit | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pricingModel, setPricingModel] = useState<PricingModel>("fixed");
  const [amountKind, setAmountKind] = useState<AmountKind>("estimate");
  const [amountMinor, setAmountMinor] = useState("");
  const [budgetCapMinor, setBudgetCapMinor] = useState("");
  const [visitFeeMinor, setVisitFeeMinor] = useState("0");
  const [visitFeeTreatment, setVisitFeeTreatment] = useState<AmountVersion["visitFeeTreatment"]>("included");
  const [serviceOutcome, setServiceOutcome] = useState<ServiceOutcome>("planned");
  const [pricingDetails, setPricingDetails] = useState("{}");
  const [reason, setReason] = useState("");

  const loadVersions = useCallback(async () => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/amount-versions`, {
        headers: authHeaders(), cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "دریافت تاریخچهٔ مبلغ ناموفق بود");
      setVersions(result.data as AmountVersion[]);
      setCommissionBenefit(result.firstContractCommissionBenefit ?? null);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "خطا در دریافت تاریخچهٔ مبلغ");
    } finally {
      setLoading(false);
    }
  }, [contractId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/amount-versions`, {
      headers: authHeaders(), cache: "no-store",
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "دریافت تاریخچهٔ مبلغ ناموفق بود");
      if (active) {
        setVersions(result.data as AmountVersion[]);
        setCommissionBenefit(result.firstContractCommissionBenefit ?? null);
      }
    }).catch((error) => {
      if (active) showToast("error", error instanceof Error ? error.message : "خطا در دریافت تاریخچهٔ مبلغ");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [contractId]);

  const propose = async () => {
    let details: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(pricingDetails);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("یک شیء JSON وارد کنید");
      details = parsed as Record<string, unknown>;
    } catch (error) {
      showToast("error", error instanceof Error ? `جزئیات قیمت نامعتبر است: ${error.message}` : "جزئیات قیمت نامعتبر است");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/amount-versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          pricingModel, amountKind, amountMinor, budgetCapMinor: budgetCapMinor || null,
          visitFeeMinor, visitFeeTreatment, serviceOutcome, pricingDetails: details, currency,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || result.error || "ثبت پیشنهاد مبلغ ناموفق بود");
      showToast("success", "پیشنهاد مبلغ نسخه‌دار ثبت شد؛ طرف مقابل باید جداگانه تصمیم بگیرد");
      setReason("");
      await loadVersions();
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "ثبت پیشنهاد ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  const decide = async (versionId: string, decision: "approve" | "reject" | "dispute") => {
    if (decision !== "approve" && reason.trim().length < 5) {
      showToast("error", "برای رد یا اختلاف، دلیل حداقل پنج‌حرفی ثبت کنید");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/amount-versions/${encodeURIComponent(versionId)}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ decision, reason: decision === "approve" ? undefined : reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || result.error || "ثبت تصمیم ناموفق بود");
      showToast("success", decision === "approve" ? "تأیید شما جداگانه ثبت شد" : "تصمیم و دلیل شما ثبت شد");
      setReason("");
      await loadVersions();
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "ثبت تصمیم ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  const issueInvoice = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/specialists/me/commission-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ contractId }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || result.error || "صدور صورتحساب ناموفق بود");
      showToast("success", result.kind === "first_contract_commission_exempt"
        ? "این قرارداد از سهمیهٔ معافیت کمیسیون متخصص استفاده کرد؛ هیچ صورتحساب یا پرداختی ایجاد نشد"
        : result.idempotent ? "صورتحساب این قرارداد قبلاً صادر شده است" : "صورتحساب کمیسیون صادر شد؛ این فقط صورتحساب است و به معنی پرداخت نیست");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "صدور صورتحساب ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  const setFinalOutcome = (kind: AmountKind) => {
    setAmountKind(kind);
    setServiceOutcome(kind === "final" ? "completed" : "planned");
  };

  return (
    <section className="surface-card space-y-4 p-5" aria-labelledby={`contract-amount-${contractId}`}>
      <div>
        <h3 id={`contract-amount-${contractId}`} className="text-sm font-bold text-text">توافق نسخه‌دار مبلغ قرارداد</h3>
        <p className="mt-1 text-xs leading-6 text-text-muted">هر تغییر، پیشنهاد تازه است. مبلغ نهایی فقط پس از ثبت تکمیل خدمت و تأیید جداگانهٔ مشتری و متخصص قابل صورتحساب است؛ برآورد یا مبلغ مورد اختلاف مبنای کمیسیون نیست.</p>
        {commissionBenefit && (
          <p className="mt-2 rounded-lg border border-accent/20 bg-accent/5 p-3 text-xs leading-6 text-text-secondary" role="status">
            {commissionBenefit.consumed
              ? `سهمیهٔ معافیت نسخه ${commissionBenefit.policyVersion ?? "—"} برای این قرارداد مصرف شده است؛ مبلغ مورد توافق ${commissionBenefit.finalAmountMinor ? BigInt(commissionBenefit.finalAmountMinor).toLocaleString("fa-IR") : "—"} ${commissionBenefit.currency ?? ""}. هیچ صورتحساب یا پرداختی از این معافیت ایجاد نمی‌شود.`
              : commissionBenefit.eligibleAtCreation
                ? `واجدشرایط‌بودن این قرارداد هنگام ایجاد با نسخه ${commissionBenefit.policyVersion} snapshot شده است. سهمیه تا تکمیل معتبر، تأیید دوطرفهٔ مبلغ نهایی و نبود اختلاف باز مصرف نمی‌شود.`
                : "این قرارداد هنگام ایجاد snapshot واجدشرایطی سهمیهٔ معافیت دریافت نکرده است؛ سیاست کمیسیون snapshot‌شدهٔ قراردادهای بعدی طبق نرخ و نسخهٔ ثبت‌شده محاسبه می‌شود."}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-text-secondary">مدل قیمت
          <select aria-label="مدل قیمت" value={pricingModel} onChange={(event) => setPricingModel(event.target.value as PricingModel)} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text">
            {Object.entries(MODEL_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-text-secondary">نوع مبلغ
          <select aria-label="نوع مبلغ" value={amountKind} onChange={(event) => setFinalOutcome(event.target.value as AmountKind)} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text">
            <option value="estimate">برآورد — صورتحساب‌ناپذیر</option>
            <option value="final">مبلغ نهایی — پس از تکمیل خدمت</option>
          </select>
        </label>
        <label className="text-xs text-text-secondary">مبلغ ({currency === "TOMAN" ? "تومان" : "ریال"})
          <input aria-label="مبلغ توافق به واحد ارزی قرارداد" inputMode="numeric" dir="ltr" value={amountMinor} onChange={(event) => setAmountMinor(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text" placeholder="مثلاً 2500000" />
        </label>
        <label className="text-xs text-text-secondary">سقف بودجه (اختیاری، {currency === "TOMAN" ? "تومان" : "ریال"})
          <input aria-label="سقف بودجه به واحد ارزی قرارداد" inputMode="numeric" dir="ltr" value={budgetCapMinor} onChange={(event) => setBudgetCapMinor(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text" placeholder="خالی = بدون سقف" />
        </label>
        <label className="text-xs text-text-secondary">هزینهٔ بازدید/کارشناسی ({currency === "TOMAN" ? "تومان" : "ریال"})
          <input aria-label="هزینه بازدید به واحد ارزی قرارداد" inputMode="numeric" dir="ltr" value={visitFeeMinor} onChange={(event) => setVisitFeeMinor(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text" />
        </label>
        <label className="text-xs text-text-secondary">نحوهٔ لحاظ بازدید
          <select aria-label="نحوه لحاظ هزینه بازدید" value={visitFeeTreatment} onChange={(event) => setVisitFeeTreatment(event.target.value as AmountVersion["visitFeeTreatment"])} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text">
            <option value="included">داخل مبلغ بالا</option><option value="additional">جداگانه</option><option value="waived">معاف / صفر</option>
          </select>
        </label>
        <label className="text-xs text-text-secondary">نتیجهٔ خدمت
          <select aria-label="نتیجه خدمت" value={serviceOutcome} onChange={(event) => setServiceOutcome(event.target.value as ServiceOutcome)} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text" disabled={amountKind === "estimate"}>
            <option value="planned">برنامه‌ریزی‌شده</option><option value="completed">تکمیل‌شده</option><option value="partial">ناتمام / جزئی</option><option value="cancelled">لغوشده</option>
          </select>
        </label>
        <label className="text-xs text-text-secondary sm:col-span-2">جزئیات ساخت‌یافتهٔ قیمت (JSON؛ ریزاقلام/نرخ ساعتی/مراحل)
          <textarea value={pricingDetails} onChange={(event) => setPricingDetails(event.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 font-mono text-xs text-text" aria-label="جزئیات ساخت‌یافتهٔ قیمت" />
        </label>
      </div>
      <Button size="sm" loading={saving} disabled={!amountMinor} onClick={propose}>ثبت پیشنهاد مبلغ / amendment</Button>

      <div className="border-t border-border pt-3">
        <h4 className="mb-2 text-xs font-bold text-text">تاریخچهٔ توافق</h4>
        {loading ? <p className="text-xs text-text-muted">در حال بارگذاری...</p> : versions.length === 0 ? <p className="text-xs text-text-muted">هنوز نسخه‌ای ثبت نشده است.</p> : (
          <ol className="space-y-3">
            {versions.map((version) => {
              const ownApproval = participantRole === "client" ? version.customerApprovedAt : version.specialistApprovedAt;
              const counterpartApproval = participantRole === "client" ? version.specialistApprovedAt : version.customerApprovedAt;
              const mayDecide = version.status === "pending" && !ownApproval;
              const mayIssueInvoice = participantRole === "specialist" && versions[0]?.id === version.id && version.status === "approved" &&
                version.amountKind === "final" && ["completed", "partial"].includes(version.serviceOutcome) &&
                Boolean(version.customerApprovedAt && version.specialistApprovedAt);
              return <li key={version.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><span className="font-bold text-text">نسخهٔ {version.revision} · {MODEL_LABEL[version.pricingModel]}</span>
                    <div className="mt-1 text-xs text-text-muted">{version.amountKind === "final" ? "نهایی" : "برآورد"} · {BigInt(version.amountMinor).toLocaleString("fa-IR")} {version.currency}</div>
                    <div className="mt-1 text-xs text-text-muted">نتیجه خدمت: {version.serviceOutcome === "planned" ? "برنامه‌ریزی‌شده" : version.serviceOutcome === "completed" ? "تکمیل‌شده" : version.serviceOutcome === "partial" ? "جزئی / ناتمام" : "لغوشده"}</div>
                    <div className="mt-1 text-xs text-text-muted">بازدید: {BigInt(version.visitFeeMinor).toLocaleString("fa-IR")} {version.currency === "TOMAN" ? "تومان" : "ریال"} · {version.visitFeeTreatment === "included" ? "داخل مبلغ" : version.visitFeeTreatment === "additional" ? "جداگانه" : "معاف"}</div>
                  </div>
                  <div className="text-left text-xs"><div className="font-semibold text-text">{STATUS_LABEL[version.status] ?? version.status}</div><time className="mt-1 block text-text-muted">{formatJalaliDate(version.createdAt)}</time></div>
                </div>
                {version.budgetCapMinor && <p className="mt-1 text-xs text-text-muted">سقف: {BigInt(version.budgetCapMinor).toLocaleString("fa-IR")} {version.currency === "TOMAN" ? "تومان" : "ریال"}</p>}
                {Object.keys(version.pricingDetails).length > 0 && <details className="mt-2 text-xs text-text-muted"><summary className="cursor-pointer">نمایش جزئیات نرخ، ریزاقلام یا مراحل</summary><pre className="mt-2 overflow-x-auto rounded-lg bg-surface-muted p-2 text-[11px]" dir="auto">{JSON.stringify(version.pricingDetails, null, 2)}</pre></details>}
                <p className="mt-2 text-[11px] text-text-muted">تأیید مشتری: {version.customerApprovedAt ? "ثبت شد" : "ثبت نشده"} · تأیید متخصص: {version.specialistApprovedAt ? "ثبت شد" : "ثبت نشده"} {counterpartApproval && !ownApproval ? "· طرف مقابل قبلاً تأیید کرده است" : ""}</p>
                {version.decisionReason && <p className="mt-2 rounded-lg bg-danger/10 p-2 text-xs text-danger">دلیل ثبت‌شده: {version.decisionReason}</p>}
                {mayDecide && <div className="mt-3 space-y-2">
                  <label className="block text-xs text-text-secondary">دلیل رد یا اختلاف (برای تصمیم تأیید لازم نیست)
                    <input aria-label="دلیل رد یا اختلاف" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} className="mt-1 w-full rounded-lg border border-border bg-surface-muted p-2 text-text" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" loading={saving} onClick={() => void decide(version.id, "approve")}>تأیید مستقل من</Button>
                    <Button size="sm" variant="outline" disabled={saving || reason.trim().length < 5} onClick={() => void decide(version.id, "reject")}>رد پیشنهاد</Button>
                    <Button size="sm" variant="outline" disabled={saving || reason.trim().length < 5} onClick={() => void decide(version.id, "dispute")}>ثبت اختلاف</Button>
                  </div>
                </div>}
                {mayIssueInvoice && <div className="mt-3"><Button size="sm" loading={saving} onClick={() => void issueInvoice()}>صدور / بازیابی idempotent صورتحساب کمیسیون</Button></div>}
              </li>;
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
