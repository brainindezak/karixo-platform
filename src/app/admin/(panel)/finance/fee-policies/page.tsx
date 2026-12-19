"use client";

import { useEffect, useState } from "react";
import { StaffPage } from "@/components/layout/StaffPage";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { authHeaders } from "@/components/auth/session";
import { showToast } from "@/components/ui/Toast";
import { formatToman } from "@/core/utils/jalali";

type FeePolicyRow = {
  id: string;
  version: number;
  name: string;
  specialistFeeType: "percentage" | "fixed";
  specialistFeeValue: number;
  currency: string;
  isActive: boolean;
  effectiveFrom: string;
  effectiveUntil: string | null;
  categoryId: string | null;
  serviceId: string | null;
  specialistId: string | null;
  priority: number;
  changeReason: string | null;
  commissionInvoiceDueHours: number;
  commissionGraceHours: number | null;
  visitFeeCommissionable: boolean;
  createdBy: string | null;
  createdAt: string;
};

type Scope = "global" | "category" | "service" | "specialist";

const emptyForm = {
  name: "",
  reason: "",
  scope: "global" as Scope,
  scopeId: "",
  specialistFeeType: "percentage" as "percentage" | "fixed",
  specialistFeeValue: "5",
  priority: "0",
  effectiveFrom: "",
  effectiveUntil: "",
  commissionInvoiceDueHours: "48",
  commissionGraceHours: "",
  visitFeeCommissionable: false,
};

export default function CommissionPoliciesPage() {
  const [rows, setRows] = useState<FeePolicyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stepUpRequired, setStepUpRequired] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/finance/fee-policies", { headers: authHeaders(), cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || "دریافت سیاست‌ها ناموفق بود");
      setRows(payload.data as FeePolicyRow[]);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "دریافت سیاست‌ها ناموفق بود");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const id = form.scope === "category" ? { categoryId: form.scopeId.trim() }
      : form.scope === "service" ? { serviceId: form.scopeId.trim() }
        : form.scope === "specialist" ? { specialistId: form.scopeId.trim() } : {};
    setSaving(true);
    try {
      const response = await fetch("/api/admin/finance/fee-policies", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          name: form.name,
          reason: form.reason,
          ...id,
          specialistFeeType: form.specialistFeeType,
          specialistFeeValue: Number(form.specialistFeeValue),
          customerFeeValue: 0,
          priority: Number(form.priority),
          effectiveFrom: form.effectiveFrom ? new Date(form.effectiveFrom).toISOString() : undefined,
          effectiveUntil: form.effectiveUntil ? new Date(form.effectiveUntil).toISOString() : null,
          commissionInvoiceDueHours: Number(form.commissionInvoiceDueHours),
          commissionGraceHours: form.commissionGraceHours === "" ? null : Number(form.commissionGraceHours),
          visitFeeCommissionable: form.visitFeeCommissionable,
        }),
      });
      const payload = await response.json();
      if (payload.error === "STEP_UP_REQUIRED") {
        setStepUpRequired(true);
        showToast("error", "برای انتشار سیاست، ابتدا احراز مجدد دومرحله‌ای انجام دهید.");
        return;
      }
      if (!response.ok || !payload.success) throw new Error(payload.message || "انتشار سیاست انجام نشد");
      setStepUpRequired(false);
      setForm(emptyForm);
      showToast("success", `نسخه ${payload.data.version} ثبت شد؛ نسخه‌های قبلی تغییر نمی‌کنند.`);
      await load();
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "انتشار سیاست انجام نشد");
    } finally {
      setSaving(false);
    }
  };

  const update = (key: keyof typeof emptyForm, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <StaffPage title="سیاست نسخه‌دار کمیسیون" maxWidth="full">
      <div className="space-y-6" dir="rtl">
        <section className="surface-card rounded-2xl border border-border p-5 text-sm leading-7">
          <h2 className="mb-2 font-bold">قواعد انتشار</h2>
          <p>نرخ مشتری در این سیاست همیشه صفر است. اولویت حل تعارض: متخصص، خدمت، دسته‌بندی، عمومی؛ داخل هر دامنه، اولویت و سپس نسخهٔ جدیدتر. قراردادهای قبلی از snapshot خود استفاده می‌کنند.</p>
          <p className="text-text-secondary">انتشار فقط برای Super Admin و با step-up معتبر مجاز است. ثبت سیاست، به‌تنهایی صورتحساب یا پرداخت کمیسیون ایجاد نمی‌کند.</p>
          {stepUpRequired && <p role="alert" className="mt-2 font-bold text-warning">احراز مجدد در تنظیمات امنیت حساب لازم است.</p>}
        </section>

        <form onSubmit={publish} className="surface-card grid gap-4 rounded-2xl border border-border p-5 md:grid-cols-2">
          <h2 className="md:col-span-2 font-bold">انتشار نسخهٔ جدید (append-only)</h2>
          <Input label="نام سیاست" value={form.name} onChange={(e) => update("name", e.target.value)} required maxLength={200} />
          <label className="grid gap-1 text-sm">دامنه
            <select className="rounded-lg border border-border bg-surface px-3 py-2" value={form.scope} onChange={(e) => update("scope", e.target.value as Scope)}>
              <option value="global">عمومی</option><option value="category">دسته‌بندی</option><option value="service">خدمت</option><option value="specialist">متخصص</option>
            </select>
          </label>
          {form.scope !== "global" && <Input label="شناسهٔ کاتالوگ یا specialist_profiles" value={form.scopeId} onChange={(e) => update("scopeId", e.target.value)} required maxLength={180} dir="ltr" />}
          <label className="grid gap-1 text-sm">نوع کمیسیون متخصص
            <select className="rounded-lg border border-border bg-surface px-3 py-2" value={form.specialistFeeType} onChange={(e) => update("specialistFeeType", e.target.value as "percentage" | "fixed")}>
              <option value="percentage">درصدی</option><option value="fixed">مبلغ ثابت</option>
            </select>
          </label>
          <Input label={form.specialistFeeType === "percentage" ? "نرخ (%)" : "مبلغ ثابت (تومان)"} type="number" min="0" step="0.01" value={form.specialistFeeValue} onChange={(e) => update("specialistFeeValue", e.target.value)} required />
          <Input label="اولویت در همین دامنه" type="number" min="-1000" max="1000" step="1" value={form.priority} onChange={(e) => update("priority", e.target.value)} required />
          <Input label="شروع اعتبار (خالی = اکنون)" type="datetime-local" value={form.effectiveFrom} onChange={(e) => update("effectiveFrom", e.target.value)} />
          <Input label="پایان اعتبار (اختیاری)" type="datetime-local" value={form.effectiveUntil} onChange={(e) => update("effectiveUntil", e.target.value)} />
          <Input label="مهلت invoice کمیسیون (ساعت)" type="number" min="1" max="720" value={form.commissionInvoiceDueHours} onChange={(e) => update("commissionInvoiceDueHours", e.target.value)} required />
          <Input label="دورهٔ ارفاق (ساعت، خالی = تعیین‌نشده)" type="number" min="0" max="720" value={form.commissionGraceHours} onChange={(e) => update("commissionGraceHours", e.target.value)} />
          <Input label="دلیل تجاری تغییر" value={form.reason} onChange={(e) => update("reason", e.target.value)} required minLength={10} maxLength={1000} />
          <div className="flex items-center gap-2 text-sm"><input id="visit-fee-commissionable" type="checkbox" aria-label="هزینهٔ کارشناسی مشمول کمیسیون باشد" checked={form.visitFeeCommissionable} onChange={(e) => update("visitFeeCommissionable", e.target.checked)} /><label htmlFor="visit-fee-commissionable">هزینهٔ کارشناسی مشمول کمیسیون باشد</label></div>
          <Button type="submit" loading={saving} className="md:col-span-2" disabled={saving}>انتشار نسخهٔ جدید</Button>
        </form>

        <section className="surface-card overflow-x-auto rounded-2xl border border-border">
          <h2 className="p-5 font-bold">تاریخچهٔ سیاست‌ها {loading ? "— در حال دریافت" : `(${rows.length})`}</h2>
          <table className="data-table min-w-[1100px]">
            <thead><tr><th>نسخه / نام</th><th>دامنه</th><th>نرخ متخصص</th><th>مهلت</th><th>اعتبار</th><th>علت / ایجادکننده</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td>v{row.version} · {row.name}<div className="text-xs text-text-muted">{row.id}</div></td>
              <td>{row.specialistId ? `متخصص ${row.specialistId}` : row.serviceId ? `خدمت ${row.serviceId}` : row.categoryId ? `دسته ${row.categoryId}` : "عمومی"}<div className="text-xs text-text-muted">priority {row.priority}</div></td>
              <td>{row.specialistFeeType === "percentage" ? `${row.specialistFeeValue}%` : formatToman(row.specialistFeeValue)}<div className="text-xs text-text-muted">کارمزد مشتری: صفر</div></td>
              <td>{row.commissionInvoiceDueHours} ساعت · ارفاق {row.commissionGraceHours ?? "نامشخص"}</td>
              <td>{new Date(row.effectiveFrom).toLocaleString("fa-IR")}<div>{row.effectiveUntil ? new Date(row.effectiveUntil).toLocaleString("fa-IR") : "بدون پایان"}</div></td>
              <td>{row.changeReason || "نسخهٔ تاریخی بدون دلیل ثبت‌شده"}<div className="text-xs text-text-muted">{row.createdBy || "سیستم/قدیمی"} · {new Date(row.createdAt).toLocaleString("fa-IR")}</div></td>
            </tr>)}{!loading && rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center">سیاستی ثبت نشده است</td></tr>}</tbody>
          </table>
        </section>
      </div>
    </StaffPage>
  );
}
