"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Save, Settings, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

interface SettingRow {
  key: string;
  value: unknown;
  description: string | null;
  category: string;
  editable: boolean;
  updatedAt: string | null;
}

interface EffectiveSetting {
  key: string;
  label: string;
  min: number;
  max: number;
  fallback: number | null;
  storedValue: number | null;
  effectiveValue: number | null;
  updatedAt: string | null;
}

const KIND_HINTS: Record<string, string> = {
  financial: "نرخ و سقف‌های زنده از «سیاست‌های تعرفه» خوانده می‌شوند؛ این ردیف مرجع تاریخی است.",
  features: "قابلیت‌ها از «پرچم‌های قابلیت» مدیریت می‌شوند.",
  verification: "فهرست مدارک از قاعده یکپارچه احراز هویت گرفته می‌شود.",
};

export default function AdminSettingsPage() {
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [effective, setEffective] = useState<EffectiveSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/system-settings", { headers: authHeaders(), cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setLoadError(data?.message || "دریافت تنظیمات انجام نشد");
        return;
      }
      setLoadError(null);
      setRows(data.data.rows || []);
      const eff: EffectiveSetting[] = data.data.effective || [];
      setEffective(eff);
      setDrafts(Object.fromEntries(eff.map((e) => [e.key, String(e.effectiveValue ?? e.fallback ?? "")])));
    } catch {
      setLoadError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial settings fetch on mount
  useEffect(() => { void load(); }, [load]);

  const saveEffective = async (item: EffectiveSetting) => {
    const value = Number(drafts[item.key]);
    if (!Number.isInteger(value) || value < item.min || value > item.max) {
      showToast("error", `مقدار «${item.label}» باید عدد صحیح بین ${item.min.toLocaleString("fa-IR")} تا ${item.max.toLocaleString("fa-IR")} باشد`);
      return;
    }
    setSavingKey(item.key);
    playClickTick();
    try {
      const res = await fetch("/api/admin/system-settings", {
        method: "PUT",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ key: item.key, value }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        playSuccessChime();
        showToast("success", "تنظیم ذخیره شد");
        await load();
      } else {
        showToast(
          "error",
          data?.error === "STEP_UP_REQUIRED"
            ? "برای تغییر تنظیمات، ابتدا از تنظیمات امنیت حساب احراز مجدد کنید"
            : data?.message || "خطا در ذخیره تنظیم",
        );
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور؛ مقدار ذخیره نشد");
    } finally {
      setSavingKey(null);
    }
  };

  const referenceRows = rows.filter((r) => !r.editable);

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>پنل مدیریت</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <h1 className="font-bold text-sm text-white">تنظیمات سیستم</h1>
          </div>
          <Settings size={18} className="text-zinc-500" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="flex items-start gap-3 rounded-2xl border border-blue-500/25 bg-blue-500/[0.06] p-4">
          <Info size={18} className="text-blue-400 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed text-zinc-300">
            این صفحه فقط روی کلیدهایی اثر می‌گذارد که هنگام اجرا واقعاً از جدول تنظیمات خوانده می‌شوند (محدودیت رزرو و پنجره
            آزادسازی وجه). کمیسیون و سقف‌های مالی از{" "}
            <Link href="/admin/finance/fee-policies" className="underline text-blue-300 hover:text-blue-200">سیاست‌های تعرفه</Link>
            {" "}و قابلیت‌ها از{" "}
            <Link href="/admin/features" className="underline text-blue-300 hover:text-blue-200">پرچم‌های قابلیت</Link>
            {" "}مدیریت می‌شوند؛ ردیف‌های مرجع زیر صرفاً برای مشاهده‌اند.
          </p>
        </div>

        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 space-y-5">
          <h2 className="font-bold text-sm text-white">تنظیمات اجرایی رزرو</h2>

          {loading ? (
            <p className="text-xs text-zinc-400">در حال بارگذاری تنظیمات…</p>
          ) : loadError ? (
            <div className="space-y-3">
              <p className="text-xs text-red-400">{loadError}</p>
              <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => { setLoading(true); void load(); }}>تلاش مجدد</Button>
            </div>
          ) : (
            effective.map((item) => (
              <div key={item.key} className="flex flex-col sm:flex-row sm:items-end gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
                <div className="flex-1 min-w-0">
                  <label htmlFor={`setting-${item.key}`} className="block text-xs font-bold text-zinc-200 mb-1">
                    {item.label}
                  </label>
                  <p className="text-[11px] text-zinc-500" dir="ltr">{item.key}</p>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    {item.storedValue === null
                      ? `مقدار ذخیره‌شده‌ای نیست؛ پیش‌فرض سیستم: ${item.fallback?.toLocaleString("fa-IR") ?? "—"}`
                      : `مقدار فعلی: ${item.storedValue.toLocaleString("fa-IR")}`}
                  </p>
                </div>
                <div className="sm:w-40">
                  <Input
                    id={`setting-${item.key}`}
                    type="number"
                    inputMode="numeric"
                    min={item.min}
                    max={item.max}
                    value={drafts[item.key] ?? ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [item.key]: e.target.value }))}
                    dir="ltr"
                  />
                </div>
                <Button
                  size="sm"
                  loading={savingKey === item.key}
                  disabled={savingKey !== null || Number(drafts[item.key]) === item.storedValue}
                  onClick={() => void saveEffective(item)}
                  className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl"
                >
                  <Save size={14} className="ml-1" />
                  ذخیره
                </Button>
              </div>
            ))
          )}
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            تغییر این تنظیمات با احراز مجدد و ثبت در لاگ ممیزی انجام می‌شود و روی رزروهای جدید اثر دارد؛ قراردادهای جاری از مقادیر ثبت‌شده در زمان خودشان پیروی می‌کنند.
          </p>
        </section>

        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 space-y-4">
          <h2 className="font-bold text-sm text-white">ردیف‌های مرجع تنظیمات</h2>
          {loading ? (
            <p className="text-xs text-zinc-400">در حال بارگذاری…</p>
          ) : referenceRows.length === 0 && !loadError ? (
            <p className="text-xs text-zinc-500">ردیفی در جدول تنظیمات ثبت نشده است.</p>
          ) : (
            <ul className="space-y-2">
              {referenceRows.map((row) => (
                <li key={row.key} className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <span className="text-xs font-bold text-zinc-200">{row.description || row.key}</span>
                    <span className="text-[10px] text-zinc-500" dir="ltr">{row.key}</span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 break-all">
                    {Array.isArray(row.value) ? row.value.join("، ") : String(row.value)}
                  </p>
                  {KIND_HINTS[row.category] && (
                    <p className="text-[11px] text-zinc-500 mt-1">{KIND_HINTS[row.category]}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
