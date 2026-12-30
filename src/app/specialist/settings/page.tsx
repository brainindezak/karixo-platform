"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock, DollarSign, MapPin, Save, Settings2, UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { Input } from "@/components/ui/Input";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

// ─── ACCOUNT SETTINGS ───────────────────────────────────────────────────────
// Split from the professional profile page: everything here is private
// account configuration (availability, work hours, pricing, travel range,
// private address). The public professional profile (bio, specialties,
// portfolio, photo) lives at /specialist/profile. Both pages save through
// the same PATCH /api/specialists/me with disjoint field subsets.

const WORK_DAYS: Array<{ key: string; labelFa: string }> = [
  { key: "saturday", labelFa: "شنبه" },
  { key: "sunday", labelFa: "یکشنبه" },
  { key: "monday", labelFa: "دوشنبه" },
  { key: "tuesday", labelFa: "سه‌شنبه" },
  { key: "wednesday", labelFa: "چهارشنبه" },
  { key: "thursday", labelFa: "پنج‌شنبه" },
  { key: "friday", labelFa: "جمعه" },
];

type SettingsPayload = {
  isAvailable: boolean;
  workHours: { days: string[]; start: string; end: string } | null;
  minProjectPrice: number | null;
  hourlyRate: number | null;
  maxTravelDistance: number;
  address: string | null;
};

export default function SpecialistSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);

  const [isAvailable, setIsAvailable] = useState(true);
  const [workDays, setWorkDays] = useState<string[]>(["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"]);
  const [workStart, setWorkStart] = useState("09:00");
  const [workEnd, setWorkEnd] = useState("18:00");
  const [minProjectPrice, setMinProjectPrice] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [maxTravelDistance, setMaxTravelDistance] = useState(0);
  const [address, setAddress] = useState("");

  const applySettings = useCallback((d: SettingsPayload) => {
    setIsAvailable(Boolean(d.isAvailable));
    setWorkDays(d.workHours?.days ?? []);
    setWorkStart(d.workHours?.start ?? "09:00");
    setWorkEnd(d.workHours?.end ?? "18:00");
    setMinProjectPrice(d.minProjectPrice != null ? String(d.minProjectPrice) : "");
    setHourlyRate(d.hourlyRate != null ? String(d.hourlyRate) : "");
    setMaxTravelDistance(typeof d.maxTravelDistance === "number" ? d.maxTravelDistance : 0);
    setAddress(d.address ?? "");
  }, []);

  const loadSettings = useCallback(() => {
    fetch("/api/specialists/me", { headers: authHeaders(), cache: "no-store" })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok || !body?.success || !body.data) {
          setNotFound(true);
          return;
        }
        applySettings(body.data as SettingsPayload);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [applySettings]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const toggleDay = (key: string) => {
    setWorkDays((prev) => (prev.includes(key) ? prev.filter((d) => d !== key) : [...prev, key]));
  };

  const handleSave = async () => {
    setSaving(true);
    playClickTick();
    try {
      const res = await fetch("/api/specialists/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          isAvailable,
          workHours:
            workDays.length > 0 ? { days: workDays, start: workStart, end: workEnd } : null,
          // Empty price inputs clear the stored price (explicit null).
          minProjectPrice: minProjectPrice.trim() === "" ? null : Number(minProjectPrice),
          hourlyRate: hourlyRate.trim() === "" ? null : Number(hourlyRate),
          maxTravelDistance: Number(maxTravelDistance) || 0,
          address,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        playSuccessChime();
        showToast("success", "تنظیمات حساب ذخیره شد");
        if (data.data) applySettings(data.data as SettingsPayload);
      } else {
        showToast("error", data?.message || "ذخیره تنظیمات انجام نشد؛ دوباره تلاش کنید");
      }
    } catch {
      showToast("error", "ارتباط با سرور برقرار نشد؛ ذخیره انجام نشد");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppPage maxWidth="4xl">
        <p className="py-16 text-center text-sm text-text-muted">در حال بارگذاری تنظیمات حساب...</p>
      </AppPage>
    );
  }

  if (notFound) {
    return (
      <AppPage maxWidth="4xl">
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="text-text-secondary">پروفایل متخصص یافت نشد</p>
          <Link href="/specialist/dashboard"><Button variant="outline">بازگشت به داشبورد</Button></Link>
        </div>
      </AppPage>
    );
  }

  const inputClass = "w-full bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-2.5 text-xs sm:text-sm text-white outline-none focus:border-blue-500";

  return (
    <AppPage maxWidth="4xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="تنظیمات حساب متخصص"
          actions={
            <Link href="/specialist/profile">
              <Button size="sm" variant="outline">
                <UserCheck size={14} className="text-accent" />
                پروفایل حرفه‌ای
              </Button>
            </Link>
          }
        />
        <p className="-mt-3 text-[11px] leading-relaxed text-zinc-500 flex items-center gap-1.5">
          <Settings2 size={13} />
          این صفحه فقط تنظیمات خصوصی حساب شماست؛ اطلاعات حرفه‌ای و رزومه در «پروفایل حرفه‌ای» ویرایش می‌شود.
        </p>

        {/* Availability */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-3" aria-labelledby="settings-availability-title">
          <h2 id="settings-availability-title" className="font-bold text-sm text-zinc-200">وضعیت فعالیت</h2>
          <label className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-xs font-bold text-zinc-200">آماده دریافت پروژه جدید</span>
              <span className="block text-[11px] text-zinc-500 mt-1 leading-relaxed">
                وقتی خاموش است، پروفایل شما همچنان نمایش داده می‌شود اما پیشنهاد و پروژهٔ جدیدی دریافت نمی‌کنید.
              </span>
            </span>
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              aria-label="آماده دریافت پروژه جدید"
              className="h-5 w-5 shrink-0 accent-emerald-500"
            />
          </label>
        </section>

        {/* Work hours */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4" aria-labelledby="settings-work-hours-title">
          <h2 id="settings-work-hours-title" className="font-bold text-sm text-zinc-200 flex items-center gap-2">
            <Clock size={16} className="text-emerald-400" /> ساعات کاری
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="روزهای کاری">
            {WORK_DAYS.map((day) => {
              const active = workDays.includes(day.key);
              return (
                <button
                  key={day.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleDay(day.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? "bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/20"
                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  {day.labelFa}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <div className="grid gap-2">
              <label htmlFor="work-start" className="text-xs font-bold text-zinc-300">شروع کار</label>
              <Input id="work-start" type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} className="bg-zinc-950" dir="ltr" />
            </div>
            <div className="grid gap-2">
              <label htmlFor="work-end" className="text-xs font-bold text-zinc-300">پایان کار</label>
              <Input id="work-end" type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} className="bg-zinc-950" dir="ltr" />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            اگر هیچ روزی انتخاب نشده باشد، «ساعات کاری» شما خالی ذخیره می‌شود.
          </p>
        </section>

        {/* Pricing */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4" aria-labelledby="settings-pricing-title">
          <h2 id="settings-pricing-title" className="font-bold text-sm text-zinc-200 flex items-center gap-2">
            <DollarSign size={16} className="text-emerald-400" /> قیمت‌گذاری
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <label htmlFor="min-project-price" className="text-xs font-bold text-zinc-300">حداقل قیمت پروژه (تومان)</label>
              <Input
                id="min-project-price"
                type="number"
                min={0}
                inputMode="numeric"
                value={minProjectPrice}
                onChange={(e) => setMinProjectPrice(e.target.value)}
                placeholder="مثلاً ۵۰۰۰۰۰"
                className="bg-zinc-950"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="hourly-rate" className="text-xs font-bold text-zinc-300">نرخ ساعتی (تومان)</label>
              <Input
                id="hourly-rate"
                type="number"
                min={0}
                inputMode="numeric"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                placeholder="مثلاً ۱۵۰۰۰۰"
                className="bg-zinc-950"
              />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            خالی گذاشتن هر مبلغ یعنی پاک شدن آن از پروفایل عمومی.
          </p>
        </section>

        {/* Range + private address */}
        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4" aria-labelledby="settings-range-title">
          <h2 id="settings-range-title" className="font-bold text-sm text-zinc-200 flex items-center gap-2">
            <MapPin size={16} className="text-emerald-400" /> محدوده فعالیت و نشانی خصوصی
          </h2>
          <div className="grid max-w-[240px] gap-2">
            <label htmlFor="max-travel-distance" className="text-xs font-bold text-zinc-300">حداکثر فاصله سفر (کیلومتر)</label>
            <Input
              id="max-travel-distance"
              type="number"
              min={0}
              max={2000}
              inputMode="numeric"
              value={maxTravelDistance}
              onChange={(e) => setMaxTravelDistance(Number(e.target.value) || 0)}
              className="bg-zinc-950"
            />
          </div>
          <div className="grid gap-2">
            <label htmlFor="private-address" className="text-xs font-bold text-zinc-300">نشانی خصوصی</label>
            <textarea
              id="private-address"
              aria-label="نشانی خصوصی"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={3}
              placeholder="نشانی کامل؛ فقط پس از شروع پروژه برای مشتری نمایش داده می‌شود و در پروفایل عمومی دیده نمی‌شود."
              className={`${inputClass} resize-none`}
            />
          </div>
        </section>

        <div className="flex justify-end">
          <Button onClick={() => void handleSave()} loading={saving} disabled={saving} size="lg">
            <Save size={16} className="ml-1" />
            ذخیره تنظیمات حساب
          </Button>
        </div>
      </div>
    </AppPage>
  );
}
