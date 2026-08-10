"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Save, Settings, DollarSign, Shield, ToggleLeft, Package } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Tabs } from "@/components/ui/Tabs";
import { showToast, ToastContainer } from "@/components/ui/Toast";

interface ToggleRowProps {
  label: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
}

/** Stateless toggle row — declared at module scope so it is not recreated every render. */
function ToggleRow({ label, description, value, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between p-4 bg-bg rounded-2xl border border-border">
      <div className="flex-1">
        <div className="font-medium text-sm">{label}</div>
        <div className="text-xs text-text-muted mt-0.5">{description}</div>
      </div>
      <button
        onClick={() => onChange(!value)}
        aria-pressed={value}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${value ? "bg-accent" : "bg-surface-active"}`}
      >
        <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${value ? "right-1" : "right-6"}`} />
      </button>
    </div>
  );
}

export default function AdminSettingsPage() {
  const [activeTab, setActiveTab] = useState("general");
  const [saving, setSaving] = useState(false);

  const [general, setGeneral] = useState({
    platformName: "کاریکسو",
    supportPhone: "021-12345678",
    supportEmail: "support@karixo.ir",
    currency: "toman",
  });

  const [financial, setFinancial] = useState({
    defaultCommissionPercent: 10,
    prePaymentPercent: 100,
    minTransactionAmount: 50000,
    maxTransactionAmount: 100000000,
    settlementDelayHours: 24,
  });

  const [features, setFeatures] = useState({
    chatEnabled: true,
    cashPaymentEnabled: false,
    reviewsEnabled: true,
    referralEnabled: false,
    aiRecommendationEnabled: false,
    urgentRequestsEnabled: true,
  });

  const save = () => {
    setSaving(true);
    setTimeout(() => {
      showToast("success", "تنظیمات با موفقیت ذخیره شد");
      setSaving(false);
    }, 700);
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">تنظیمات سیستم</h1>
          </div>
          <Button size="sm" onClick={save} loading={saving}>
            <Save size={14} />
            ذخیره تغییرات
          </Button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <Tabs
          tabs={[
            { id: "general", label: "عمومی", icon: <Settings size={14} /> },
            { id: "financial", label: "مالی", icon: <DollarSign size={14} /> },
            { id: "features", label: "قابلیت‌ها", icon: <ToggleLeft size={14} /> },
            { id: "security", label: "امنیت", icon: <Shield size={14} /> },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {activeTab === "general" && (
            <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
              <h3 className="font-bold mb-2">تنظیمات عمومی پلتفرم</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="نام پلتفرم"
                  value={general.platformName}
                  onChange={(e) => setGeneral({ ...general, platformName: e.target.value })}
                />
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1.5">واحد پول</label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setGeneral({ ...general, currency: "toman" })}
                      className={`flex-1 py-2.5 rounded-xl border text-sm ${general.currency === "toman" ? "border-accent bg-accent/10 text-accent" : "border-border"}`}
                    >
                      تومان
                    </button>
                    <button
                      onClick={() => setGeneral({ ...general, currency: "rial" })}
                      className={`flex-1 py-2.5 rounded-xl border text-sm ${general.currency === "rial" ? "border-accent bg-accent/10 text-accent" : "border-border"}`}
                    >
                      ریال
                    </button>
                  </div>
                </div>
                <Input
                  label="تلفن پشتیبانی"
                  value={general.supportPhone}
                  onChange={(e) => setGeneral({ ...general, supportPhone: e.target.value })}
                  dir="ltr"
                />
                <Input
                  label="ایمیل پشتیبانی"
                  value={general.supportEmail}
                  onChange={(e) => setGeneral({ ...general, supportEmail: e.target.value })}
                  type="email"
                  dir="ltr"
                />
              </div>
            </div>
          )}

          {activeTab === "financial" && (
            <div className="space-y-4">
              <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
                <h3 className="font-bold mb-2">تنظیمات کمیسیون</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="درصد کمیسیون پیش‌فرض (%)"
                    type="number"
                    value={financial.defaultCommissionPercent}
                    onChange={(e) => setFinancial({ ...financial, defaultCommissionPercent: Number(e.target.value) })}
                    hint="از هر تراکنش این درصد کمیسیون محاسبه می‌شود"
                  />
                  <Input
                    label="درصد پیش‌پرداخت (%)"
                    type="number"
                    value={financial.prePaymentPercent}
                    onChange={(e) => setFinancial({ ...financial, prePaymentPercent: Number(e.target.value) })}
                    hint="۱۰۰٪ یعنی پرداخت کامل قبل از سرویس"
                  />
                </div>
              </div>

              <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
                <h3 className="font-bold mb-2">محدودیت تراکنش</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="حداقل مبلغ (تومان)"
                    type="number"
                    value={financial.minTransactionAmount}
                    onChange={(e) => setFinancial({ ...financial, minTransactionAmount: Number(e.target.value) })}
                    dir="ltr"
                  />
                  <Input
                    label="حداکثر مبلغ (تومان)"
                    type="number"
                    value={financial.maxTransactionAmount}
                    onChange={(e) => setFinancial({ ...financial, maxTransactionAmount: Number(e.target.value) })}
                    dir="ltr"
                  />
                </div>
                <Input
                  label="تاخیر تسویه (ساعت)"
                  type="number"
                  value={financial.settlementDelayHours}
                  onChange={(e) => setFinancial({ ...financial, settlementDelayHours: Number(e.target.value) })}
                  hint="مدت زمان انتظار پس از تکمیل سرویس قبل از تسویه"
                />
              </div>
            </div>
          )}

          {activeTab === "features" && (
            <div className="bg-surface border border-border rounded-3xl p-6 space-y-3">
              <h3 className="font-bold mb-2">پرچم‌های قابلیت‌ها</h3>
              <ToggleRow
                label="سیستم چت"
                description="امکان چت بین مشتری و متخصص"
                value={features.chatEnabled}
                onChange={(v) => setFeatures({ ...features, chatEnabled: v })}
              />
              <ToggleRow
                label="پرداخت نقدی"
                description="امکان انتخاب روش پرداخت نقدی"
                value={features.cashPaymentEnabled}
                onChange={(v) => setFeatures({ ...features, cashPaymentEnabled: v })}
              />
              <ToggleRow
                label="نظرات و امتیازدهی"
                description="فعال بودن سیستم نظرات"
                value={features.reviewsEnabled}
                onChange={(v) => setFeatures({ ...features, reviewsEnabled: v })}
              />
              <ToggleRow
                label="سیستم معرفی دوستان"
                description="سیستم رفرال و پاداش"
                value={features.referralEnabled}
                onChange={(v) => setFeatures({ ...features, referralEnabled: v })}
              />
              <ToggleRow
                label="پیشنهاد هوشمند (AI)"
                description="پیشنهاد متخصص بر اساس هوش مصنوعی"
                value={features.aiRecommendationEnabled}
                onChange={(v) => setFeatures({ ...features, aiRecommendationEnabled: v })}
              />
              <ToggleRow
                label="درخواست‌های فوری"
                description="امکان ثبت درخواست فوری"
                value={features.urgentRequestsEnabled}
                onChange={(v) => setFeatures({ ...features, urgentRequestsEnabled: v })}
              />
            </div>
          )}

          {activeTab === "security" && (
            <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
              <h3 className="font-bold mb-2">تنظیمات امنیتی</h3>
              <Input
                label="حداکثر تلاش ورود ناموفق"
                type="number"
                defaultValue={5}
              />
              <Input
                label="مدت انقضای نشست (دقیقه)"
                type="number"
                defaultValue={60}
              />
              <Input
                label="مدت انقضای OTP (ثانیه)"
                type="number"
                defaultValue={120}
              />
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
