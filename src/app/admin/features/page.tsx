"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, ToggleLeft, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { showToast } from "@/components/ui/Toast";
import { formatJalaliDateTime } from "@/core/utils/jalali";

interface FeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
  rolloutPercent: number;
  updatedAt: string;
}

export default function AdminFeatureFlagsPage() {
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/feature-flags", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setFlags(data.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = async (flag: FeatureFlag) => {
    setUpdating(flag.key);
    try {
      const res = await fetch("/api/feature-flags", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: flag.key, enabled: !flag.enabled }),
      });
      const data = await res.json();
      if (res.ok) {
        setFlags((prev) => prev.map((f) => (f.key === flag.key ? data.data : f)));
        showToast("success", data.message);
      } else {
        showToast("error", data.message || "خطا در به‌روزرسانی");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setUpdating(null);
    }
  };

  const updateRollout = async (flag: FeatureFlag, value: number) => {
    setFlags((prev) => prev.map((f) => (f.key === flag.key ? { ...f, rolloutPercent: value } : f)));
    await fetch("/api/feature-flags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: flag.key, rolloutPercent: value }),
    }).catch(() => showToast("error", "خطا در ذخیره درصد انتشار"));
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">مدیریت قابلیت‌ها</h1>
          </div>
          <Button variant="outline" size="sm" onClick={load} loading={loading}>
            <RefreshCcw size={14} />
            به‌روزرسانی
          </Button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-[#3b82f6]/10 border border-[#3b82f6]/20 rounded-2xl p-4 mb-6">
          <p className="text-sm text-[#a1a1aa] leading-relaxed">
            <strong className="text-[#fafafa]">Feature Flags</strong> امکان فعال یا غیرفعال کردن قابلیت‌های
            پلتفرم را بدون تغییر کد فراهم می‌کند. تغییرات بلافاصله روی کل سیستم اعمال می‌شود.
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full rounded-3xl" />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {flags.map((flag) => (
              <div key={flag.key} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      flag.enabled ? "bg-[#22c55e]/10 text-[#22c55e]" : "bg-[#27272a] text-[#71717a]"
                    }`}>
                      <ToggleLeft size={20} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h3 className="font-bold text-sm">{flag.description}</h3>
                        <Badge variant={flag.enabled ? "success" : "default"} size="sm">
                          {flag.enabled ? "فعال" : "غیرفعال"}
                        </Badge>
                      </div>
                      <code className="text-xs text-[#71717a] font-mono">{flag.key}</code>
                      <p className="text-[10px] text-[#52525b] mt-1">
                        آخرین تغییر: {formatJalaliDateTime(flag.updatedAt)}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => toggle(flag)}
                    disabled={updating === flag.key}
                    aria-label={`تغییر وضعیت ${flag.description}`}
                    className={`relative w-12 h-6 rounded-full transition-colors shrink-0 disabled:opacity-50 ${
                      flag.enabled ? "bg-[#22c55e]" : "bg-[#3f3f46]"
                    }`}
                  >
                    <span
                      className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                        flag.enabled ? "right-1" : "right-7"
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-4 border-t border-[#27272a]">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs text-[#a1a1aa]">درصد انتشار تدریجی</label>
                    <span className="text-xs font-bold text-[#3b82f6]">
                      {flag.rolloutPercent.toLocaleString("fa-IR")}٪
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={flag.rolloutPercent}
                    onChange={(e) => updateRollout(flag, Number(e.target.value))}
                    disabled={!flag.enabled}
                    className="w-full accent-[#3b82f6] disabled:opacity-40"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
