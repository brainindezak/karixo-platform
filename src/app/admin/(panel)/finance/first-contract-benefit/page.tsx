"use client";

import { useEffect, useState } from "react";
import { StaffPage } from "@/components/layout/StaffPage";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { authHeaders } from "@/components/auth/session";
import { showToast } from "@/components/ui/Toast";

type Policy = {
  version: number;
  name: string;
  enabled: boolean;
  effectiveFrom: string;
  effectiveUntil: string | null;
  changeReason: string;
  createdBy: string | null;
  createdAt: string;
};

const blank = { name: "معافیت کمیسیون اولین قرارداد تکمیل‌شده", enabled: true, effectiveFrom: "", effectiveUntil: "", reason: "" };

export default function FirstContractBenefitAdminPage() {
  const [rows, setRows] = useState<Policy[]>([]);
  const [form, setForm] = useState(blank);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stepUp, setStepUp] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/finance/first-contract-benefit", { headers: authHeaders(), cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || "بارگذاری تاریخچه ناموفق بود");
      setRows(payload.data as Policy[]);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "بارگذاری تاریخچه ناموفق بود");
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
    setSaving(true);
    try {
      const response = await fetch("/api/admin/finance/first-contract-benefit", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          name: form.name,
          enabled: form.enabled,
          reason: form.reason,
          effectiveFrom: form.effectiveFrom ? new Date(form.effectiveFrom).toISOString() : undefined,
          effectiveUntil: form.effectiveUntil ? new Date(form.effectiveUntil).toISOString() : null,
        }),
      });
      const payload = await response.json();
      if (payload.error === "STEP_UP_REQUIRED") {
        setStepUp(true);
        showToast("error", "برای انتشار تنظیم مالی، احراز مجدد دومرحله‌ای لازم است.");
        return;
      }
      if (!response.ok || !payload.success) throw new Error(payload.message || "انتشار نسخه ناموفق بود");
      setStepUp(false);
      setForm(blank);
      showToast("success", `نسخه ${payload.data.version} ثبت شد؛ تغییر در زمان مؤثرش اعمال می‌شود.`);
      await load();
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "انتشار نسخه ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffPage title="سهمیهٔ اولین قرارداد رایگان" maxWidth="full">
      <div className="space-y-6" dir="rtl">
        <section className="surface-card space-y-2 rounded-2xl border border-border p-5 text-sm leading-7">
          <h2 className="font-bold">حدود اثر این تنظیم</h2>
          <p>این کمپین فقط سهم کمیسیون متخصص را برای حداکثر یک قرارداد واجدشرایط هر متخصص معاف می‌کند. هزینهٔ تازه‌ای برای مشتری ایجاد نمی‌شود و هیچ invoice، بدهی کمیسیون یا پرداختی برای قرارداد معاف ساخته نمی‌شود.</p>
          <p>واجدشرایط‌بودن هنگام ایجاد قرارداد snapshot می‌شود؛ سهمیه تنها پس از تکمیل ثبت‌شده، مبلغ نهایی مثبت و مورد تأیید دوطرفه و نبود اختلاف باز، در دیتابیس اتمیک مصرف می‌شود. تغییرات فقط نسخهٔ تازه می‌سازند و عطف‌به‌ماسبق نیستند.</p>
          <p className="text-text-secondary">هر انتشار فقط برای Super Admin و با step-up مجاز است. برای توقف یا شروع آینده، نسخهٔ جدید با زمان مؤثر تنظیم کنید؛ ردیف‌های قبلی قابل ویرایش یا حذف نیستند. صدور invoice از پرداخت واقعی جداست.</p>
          {stepUp && <p role="alert" className="font-bold text-warning">احراز مجدد دومرحله‌ای حساب لازم است.</p>}
        </section>

        <form onSubmit={publish} className="surface-card grid gap-4 rounded-2xl border border-border p-5 md:grid-cols-2">
          <h2 className="md:col-span-2 font-bold">انتشار نسخهٔ جدید و تاریخ‌دار</h2>
          <Input label="نام نسخه" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required maxLength={200} />
          <div className="flex items-center gap-3 text-sm">
            <input id="first-contract-benefit-enabled" aria-label="فعال‌بودن کمپین از زمان مؤثر" type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} />
            <label htmlFor="first-contract-benefit-enabled">فعال‌بودن کمپین از زمان مؤثر</label>
          </div>
          <Input label="شروع اعتبار (خالی = حدود یک دقیقه بعد؛ تاریخ انتخابی هم باید دست‌کم یک دقیقه آینده باشد)" type="datetime-local" value={form.effectiveFrom} onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })} />
          <Input label="پایان اعتبار (اختیاری)" type="datetime-local" value={form.effectiveUntil} onChange={(event) => setForm({ ...form, effectiveUntil: event.target.value })} />
          <Input label="دلیل تغییر (برای ممیزی)" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} required minLength={10} maxLength={1000} />
          <Button type="submit" className="md:col-span-2" loading={saving} disabled={saving}>ثبت append-only نسخه</Button>
        </form>

        <section className="surface-card overflow-x-auto rounded-2xl border border-border">
          <h2 className="p-5 font-bold">تاریخچهٔ نسخه‌ها {loading ? "— در حال بارگذاری" : `(${rows.length})`}</h2>
          <table className="data-table min-w-[850px]">
            <thead><tr><th>نسخه</th><th>وضعیت</th><th>شروع</th><th>پایان</th><th>دلیل</th><th>ثبت‌کننده / زمان ثبت</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.version}>
              <td>v{row.version} · {row.name}</td>
              <td>{row.enabled ? "فعال از زمان مؤثر" : "غیرفعال از زمان مؤثر"}</td>
              <td>{new Date(row.effectiveFrom).toLocaleString("fa-IR")}</td>
              <td>{row.effectiveUntil ? new Date(row.effectiveUntil).toLocaleString("fa-IR") : "بدون پایان"}</td>
              <td>{row.changeReason}</td>
              <td>{row.createdBy ?? "نسخهٔ اولیهٔ سامانه"}<div className="text-xs text-text-muted">{new Date(row.createdAt).toLocaleString("fa-IR")}</div></td>
            </tr>)}{!loading && rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center">نسخه‌ای ثبت نشده است</td></tr>}</tbody>
          </table>
        </section>
      </div>
    </StaffPage>
  );
}
