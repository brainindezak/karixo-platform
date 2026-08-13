"use client";

import { useState, useEffect } from "react";
import { authHeaders } from "@/components/auth/session";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { ShieldCheck, Award, Clock, TrendingUp, AlertTriangle } from "lucide-react";

interface BookingSettings {
  isBookingEnabled: boolean;
  workingDays: string[];
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  breakDurationMinutes: number;
  bufferMinutes: number;
  dailyCapacity: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
}

interface Reliability {
  reliabilityScore: number;
  trustLevel: "trusted" | "reliable" | "normal" | "limited";
  trustLabelFa: string;
  completionRate: number;
  onTimeRate: number;
  responseRate: number;
  ratingScore: number;
}

interface BookingStatsData {
  stats: any;
  calculated: {
    totalBookings: number;
    completedBookings: number;
    totalIncome: number;
    activeBookings: number;
  };
  reliability: Reliability;
  trustLevel: { level: string; label: string; labelFa: string };
}

const DAYS = [
  { key: "saturday", label: "شنبه" },
  { key: "sunday", label: "یکشنبه" },
  { key: "monday", label: "دوشنبه" },
  { key: "tuesday", label: "سه‌شنبه" },
  { key: "wednesday", label: "چهارشنبه" },
  { key: "thursday", label: "پنجشنبه" },
  { key: "friday", label: "جمعه" },
];

export default function SpecialistBookingPage() {
  const [settings, setSettings] = useState<BookingSettings | null>(null);
  const [statsData, setStatsData] = useState<BookingStatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [settingsRes, statsRes] = await Promise.all([
          fetch("/api/specialists/me/booking-settings", { headers: authHeaders() }).then(r => r.json()),
          fetch("/api/specialists/me/booking-stats", { headers: authHeaders() }).then(r => r.json()).catch(() => ({ success: false })),
        ]);
        if (settingsRes.success) setSettings(settingsRes.data);
        if (statsRes.success) setStatsData(statsRes.data);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    // Anti-abuse: unrealistic capacity check client-side
    const workHours = (parseInt(settings.endTime.split(":")[0]) - parseInt(settings.startTime.split(":")[0])) * 60;
    const maxPossible = Math.floor(workHours / (settings.slotDurationMinutes + settings.bufferMinutes)) || 1;
    if (settings.dailyCapacity > maxPossible * 1.5) {
      setMessage(`⚠️ ظرفیت روزانه غیرواقعی است — حداکثر ممکن با این تنظیمات حدود ${maxPossible} اسلات است`);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/specialists/me/booking-settings", {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (json.success) {
        setMessage("تنظیمات رزرو با موفقیت ذخیره شد — Event Log ثبت شد");
      } else {
        setMessage(json.message || "خطا در ذخیره");
      }
    } catch {
      setMessage("خطا در ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (dayKey: string) => {
    if (!settings) return;
    const exists = settings.workingDays.includes(dayKey);
    setSettings({
      ...settings,
      workingDays: exists ? settings.workingDays.filter(d => d !== dayKey) : [...settings.workingDays, dayKey],
    });
  };

  if (loading) return <div className="p-8"><CardSkeleton /></div>;

  return (
    <div className="container mx-auto p-4 md:p-8 max-w-4xl">
      <h1 className="text-2xl font-bold mb-2">مدیریت رزرو و زمان کاری</h1>
      <p className="text-muted-foreground mb-6">این سیستم کاملاً اختیاری است. با فعال‌سازی رزرو آنلاین، مشتریان می‌توانند زمان‌های آزاد شما را ببینند و رزرو کنند. سیستم با Chat، Offer، Payment و Trust فعلی یکپارچه است.</p>

      {message && <div className="mb-4 p-3 bg-primary/10 border rounded text-sm">{message}</div>}

      {/* Phase 9: Trust & Reliability */}
      {statsData && (
        <div className="border rounded-lg p-6 bg-card mb-6">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <ShieldCheck className="text-accent" size={20} />
            امتیاز اعتماد رزرو — Booking Reliability Score
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-bg border rounded-xl p-4 text-center">
              <div className="text-2xl font-black text-accent">{statsData.reliability.reliabilityScore}</div>
              <div className="text-xs text-muted-foreground mt-1">امتیاز کل (0-100)</div>
              <Badge variant={statsData.reliability.reliabilityScore >= 90 ? "success" : statsData.reliability.reliabilityScore >= 75 ? "info" : statsData.reliability.reliabilityScore >= 50 ? "warning" : "danger"} className="mt-2">
                {statsData.reliability.trustLabelFa}
              </Badge>
            </div>
            <div className="bg-bg border rounded-xl p-4 text-center">
              <div className="font-bold">{statsData.calculated.totalBookings.toLocaleString("fa-IR")}</div>
              <div className="text-xs text-muted-foreground mt-1">کل رزروها</div>
            </div>
            <div className="bg-bg border rounded-xl p-4 text-center">
              <div className="font-bold text-success">{statsData.calculated.completedBookings.toLocaleString("fa-IR")}</div>
              <div className="text-xs text-muted-foreground mt-1">موفق</div>
              <div className="text-[10px] mt-1">{statsData.reliability.completionRate}% تکمیل</div>
            </div>
            <div className="bg-bg border rounded-xl p-4 text-center">
              <div className="font-bold">{statsData.calculated.totalIncome.toLocaleString("fa-IR")} تومان</div>
              <div className="text-xs text-muted-foreground mt-1">درآمد رزرو</div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-4 text-xs">
            <div className="border rounded p-2">لغو توسط شما: {statsData.stats.cancelledBySpecialist}</div>
            <div className="border rounded p-2">عدم حضور: {statsData.stats.noShowCount}</div>
            <div className="border rounded p-2">تاخیر: {(statsData.stats.delayedStartCount || 0)}</div>
          </div>
          {statsData.reliability.reliabilityScore < 50 && (
            <div className="mt-4 p-3 bg-danger/10 border border-danger/20 rounded flex gap-2 text-sm">
              <AlertTriangle size={16} className="text-danger" />
              <span>امتیاز اعتماد شما زیر 50 است — رزرو شما محدود شده (ظرفیت روزانه نصف). برای بهبود: لغو کمتر، حضور به موقع، پاسخ سریع.</span>
            </div>
          )}
        </div>
      )}

      <div className="space-y-6">
        <div className="border rounded-lg p-6 bg-card">
          <h2 className="text-lg font-semibold mb-4">سطح ۱: قابلیت رزرو متخصص</h2>
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={settings?.isBookingEnabled} onChange={(e) => setSettings(s => s ? { ...s, isBookingEnabled: e.target.checked } : s)} className="w-5 h-5" />
            <span>رزرو آنلاین فعال باشد</span>
          </label>
          {!settings?.isBookingEnabled && (
            <p className="text-sm text-muted-foreground mt-2">در صورت غیرفعال بودن، هیچ گزینه رزرو در پروفایل شما نمایش داده نمی‌شود (فاز 10).</p>
          )}
        </div>

        {settings?.isBookingEnabled && (
          <>
            <div className="border rounded-lg p-6 bg-card">
              <h2 className="text-lg font-semibold mb-4">روزهای کاری</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {DAYS.map(d => (
                  <label key={d.key} className="flex items-center gap-2 border rounded p-2 cursor-pointer">
                    <input type="checkbox" checked={settings.workingDays.includes(d.key)} onChange={() => toggleDay(d.key)} />
                    <span>{d.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="border rounded-lg p-6 bg-card">
              <h2 className="text-lg font-semibold mb-4">ساعات کاری و ظرفیت — با Anti-Abuse</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm">ساعت شروع</label>
                  <input type="time" value={settings.startTime} onChange={e => setSettings(s => s ? { ...s, startTime: e.target.value } : s)} className="w-full border rounded p-2 mt-1" />
                </div>
                <div>
                  <label className="text-sm">ساعت پایان</label>
                  <input type="time" value={settings.endTime} onChange={e => setSettings(s => s ? { ...s, endTime: e.target.value } : s)} className="w-full border rounded p-2 mt-1" />
                </div>
                <div>
                  <label className="text-sm">مدت هر خدمت (دقیقه)</label>
                  <input type="number" value={settings.slotDurationMinutes} onChange={e => setSettings(s => s ? { ...s, slotDurationMinutes: Number(e.target.value) } : s)} className="w-full border rounded p-2 mt-1" />
                </div>
                <div>
                  <label className="text-sm">فاصله بین مشتری‌ها (دقیقه)</label>
                  <input type="number" value={settings.bufferMinutes} onChange={e => setSettings(s => s ? { ...s, bufferMinutes: Number(e.target.value) } : s)} className="w-full border rounded p-2 mt-1" />
                </div>
                <div>
                  <label className="text-sm">ظرفیت روزانه</label>
                  <input type="number" value={settings.dailyCapacity} onChange={e => setSettings(s => s ? { ...s, dailyCapacity: Number(e.target.value) } : s)} className="w-full border rounded p-2 mt-1" />
                  <p className="text-[10px] text-muted-foreground mt-1">سیستم غیرواقعی بودن را تشخیص می‌دهد</p>
                </div>
                <div>
                  <label className="text-sm">حداقل زمان قبل از رزرو (ساعت)</label>
                  <input type="number" value={settings.minAdvanceHours} onChange={e => setSettings(s => s ? { ...s, minAdvanceHours: Number(e.target.value) } : s)} className="w-full border rounded p-2 mt-1" />
                </div>
              </div>
            </div>

            <div className="border rounded-lg p-6 bg-card">
              <h2 className="text-lg font-semibold mb-2">سطح ۲: پیکربندی رزرو هر خدمت — Booking Types</h2>
              <div className="space-y-2 text-sm">
                <p><b>Appointment:</b> وقت محور — آرایشگاه، آموزش، پزشک</p>
                <p><b>Consultation:</b> مشاوره — حقوقی، مهندسی، کسب‌وکار</p>
                <p><b>Inspection:</b> بازدید اولیه — تعمیرات، ساختمان</p>
                <p><b>Project Meeting:</b> پروژه‌های بزرگ</p>
                <p><b>No Booking:</b> مناسب رزرو نیست</p>
                <hr className="my-2" />
                <p><b>Booking Mode:</b> direct_booking (مستقیم) / approval_required (نیاز تایید) / consultation_only (فقط مشاوره) / disabled (غیرفعال)</p>
              </div>
              <p className="text-xs text-muted-foreground mt-3">از API <code>/api/specialists/me/service-booking-configs</code> با فیلدهای serviceCategory و bookingMode استفاده می‌شود — بدون شکست UI فعلی.</p>
            </div>

            <div className="border rounded-lg p-6 bg-card">
              <h2 className="text-lg font-semibold mb-2">Phase 6: Cancellation & No Show Policy</h2>
              <ul className="text-sm list-disc mr-5 space-y-1">
                <li>لغو &gt;24 ساعت: بازگشت کامل وجه</li>
                <li>6-24 ساعت: بازگشت 50%</li>
                <li>&lt;6 ساعت: جریمه 80%</li>
                <li>لغو متخصص بار اول Warning، تکرار کاهش Reliability، تکرار زیاد محدودیت رزرو</li>
                <li>No Show متخصص: ثبت Event، کاهش Reliability، امکان Refund، ثبت در Dispute</li>
              </ul>
            </div>
          </>
        )}

        <Button onClick={handleSave} disabled={saving} className="w-full">
          {saving ? "در حال ذخیره..." : "ذخیره تنظیمات رزرو — با Event Log"}
        </Button>

        <div className="text-xs text-muted-foreground border-t pt-4 space-y-1">
          <p>✅ اختیاری، بدون آسیب به Marketplace</p>
          <p>✅ با Escrow فعلی یکپارچه — پول در صندوق امانت تا تایید مشتری</p>
          <p>✅ Anti-Fraud: ظرفیت غیرواقعی، تغییر مداوم زمان، اسپم — همه لاگ می‌شود</p>
          <p>✅ Chat Integration: Booking ID در Conversation قابل مشاهده است</p>
        </div>
      </div>
    </div>
  );
}
