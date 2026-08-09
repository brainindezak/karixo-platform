"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Activity, Database, ShieldCheck, CreditCard, MessageSquare, HardDrive, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

interface ServiceStatus {
  ok: boolean;
  latencyMs?: number;
  message: string;
}

interface SystemStatus {
  status: string;
  checkedAt: string;
  uptimeSeconds: number;
  services: Record<string, ServiceStatus>;
}

const serviceMeta: Record<string, { label: string; icon: React.ReactNode }> = {
  api: { label: "API", icon: <Activity size={20} /> },
  database: { label: "پایگاه داده", icon: <Database size={20} /> },
  auth: { label: "احراز هویت", icon: <ShieldCheck size={20} /> },
  payment: { label: "پرداخت", icon: <CreditCard size={20} /> },
  chat: { label: "چت", icon: <MessageSquare size={20} /> },
  storage: { label: "ذخیره‌سازی", icon: <HardDrive size={20} /> },
};

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h.toLocaleString("fa-IR")} ساعت ${m.toLocaleString("fa-IR")} دقیقه ${s.toLocaleString("fa-IR")} ثانیه`;
}

export default function AdminSystemPage() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/system/status", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setStatus(data.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">وضعیت سیستم</h1>
          </div>
          <Button variant="outline" size="sm" onClick={load} loading={loading}>
            <RefreshCcw size={14} />
            به‌روزرسانی
          </Button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {loading && !status ? (
          <div className="text-center text-[#a1a1aa]">در حال بررسی وضعیت...</div>
        ) : status ? (
          <div className="space-y-6">
            <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <h2 className="text-xl font-bold">وضعیت کلی پلتفرم</h2>
                  <Badge variant={status.status === "operational" ? "success" : "warning"}>
                    {status.status === "operational" ? "عملیاتی" : "کاهش کیفیت"}
                  </Badge>
                </div>
                <p className="text-sm text-[#71717a]">
                  آخرین بررسی: {new Date(status.checkedAt).toLocaleString("fa-IR")}
                </p>
              </div>
              <div className="text-sm text-[#a1a1aa]">
                زمان کارکرد: <span className="font-bold text-[#fafafa]">{formatUptime(status.uptimeSeconds)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(status.services).map(([key, service]) => {
                const meta = serviceMeta[key] || { label: key, icon: <Activity size={20} /> };
                return (
                  <div key={key} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
                    <div className="flex items-start justify-between mb-4">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${service.ok ? "bg-[#22c55e]/10 text-[#22c55e]" : "bg-[#ef4444]/10 text-[#ef4444]"}`}>
                        {meta.icon}
                      </div>
                      <Badge variant={service.ok ? "success" : "danger"}>{service.ok ? "سالم" : "خطا"}</Badge>
                    </div>
                    <h3 className="font-bold mb-1">{meta.label}</h3>
                    <p className="text-xs text-[#71717a] leading-relaxed mb-3">{service.message}</p>
                    {typeof service.latencyMs === "number" && (
                      <div className="text-xs text-[#a1a1aa]">
                        تاخیر: {service.latencyMs.toLocaleString("fa-IR")}ms
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="text-center text-[#ef4444]">امکان دریافت وضعیت سیستم وجود ندارد</div>
        )}
      </main>
    </div>
  );
}
