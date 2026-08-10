"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, TrendingUp, Percent, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatToman } from "@/core/utils/jalali";

interface RevenuePoint {
  day: string;
  value: number;
}
interface CategorySlice {
  label: string;
  value: number;
  color: string;
}
interface FunnelStep {
  label: string;
  value: number;
}
interface Analytics {
  revenueByDay: RevenuePoint[];
  requestsByCategory: CategorySlice[];
  funnel: FunnelStep[];
  kpis: {
    registrationRate: number;
    offerConversion: number;
    paymentSuccess: number;
    avgTicketSize: number;
    activeSpecialists: number;
    monthlyRevenue: number;
  };
}

function BarChart({ data }: { data: RevenuePoint[] }) {
  const max = Math.max(...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2 h-44" dir="rtl">
      {data.map((point) => {
        const height = (point.value / max) * 100;
        return (
          <div key={point.day} className="flex-1 flex flex-col items-center gap-2 group">
            <span className="text-[9px] text-text-muted opacity-0 group-hover:opacity-100 transition-opacity">
              {(point.value / 1000000).toFixed(1)}M
            </span>
            <div className="w-full flex items-end" style={{ height: "130px" }}>
              <div
                className="w-full bg-gradient-to-t from-accent to-[#60a5fa] rounded-t-lg transition-all group-hover:from-accent-hover"
                style={{ height: `${height}%` }}
              />
            </div>
            <span className="text-[9px] text-text-secondary whitespace-nowrap">{point.day}</span>
          </div>
        );
      })}
    </div>
  );
}

function DonutChart({ data }: { data: CategorySlice[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const radius = 60;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex items-center gap-6">
      <div className="relative shrink-0">
        <svg width="160" height="160" viewBox="0 0 160 160" className="-rotate-90">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#27272a" strokeWidth="20" />
          {data.map((slice, index) => {
            const portion = slice.value / total;
            const dash = portion * circumference;
            // Running offset is derived from previous slices — no render-time mutation.
            const sliceOffset = data
              .slice(0, index)
              .reduce((sum, s) => sum + (s.value / total) * circumference, 0);
            return (
              <circle
                key={slice.label}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="20"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-sliceOffset}
                strokeLinecap="butt"
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold">{total.toLocaleString("fa-IR")}</span>
          <span className="text-[9px] text-text-muted">درخواست</span>
        </div>
      </div>
      <div className="flex-1 space-y-2">
        {data.map((slice) => (
          <div key={slice.label} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: slice.color }} />
              {slice.label}
            </span>
            <span className="text-text-secondary">{((slice.value / total) * 100).toFixed(0)}٪</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FunnelChart({ data }: { data: FunnelStep[] }) {
  const max = data[0]?.value || 1;
  return (
    <div className="space-y-2">
      {data.map((step, index) => {
        const width = (step.value / max) * 100;
        const prev = index > 0 ? data[index - 1].value : step.value;
        const conversion = index === 0 ? 100 : (step.value / prev) * 100;
        return (
          <div key={step.label}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-text-secondary">{step.label}</span>
              <span className="text-text-muted">
                {step.value.toLocaleString("fa-IR")}
                {index > 0 && (
                  <span className="text-success mr-2">({conversion.toFixed(0)}٪)</span>
                )}
              </span>
            </div>
            <div className="h-6 bg-bg rounded-lg overflow-hidden" dir="rtl">
              <div
                className="h-full bg-gradient-to-l from-accent to-[#1d4ed8] rounded-lg transition-all"
                style={{ width: `${width}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/analytics")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setData(d.data);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg p-6 max-w-7xl mx-auto">
        <Skeleton className="h-24 w-full rounded-3xl mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-72 w-full rounded-3xl" />
          <Skeleton className="h-72 w-full rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const kpiCards = [
    { label: "نرخ ثبت‌نام", value: `${data.kpis.registrationRate}٪`, icon: <Percent size={18} />, color: "text-accent" },
    { label: "نرخ تبدیل پیشنهاد", value: `${data.kpis.offerConversion}٪`, icon: <TrendingUp size={18} />, color: "text-success" },
    { label: "موفقیت پرداخت", value: `${data.kpis.paymentSuccess}٪`, icon: <Wallet size={18} />, color: "text-warning" },
    { label: "درآمد ماهانه", value: `${(data.kpis.monthlyRevenue / 1000000).toFixed(0)}M`, icon: <BarChart3 size={18} />, color: "text-success" },
  ];

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">تحلیل کسب‌وکار</h1>
          </div>
          <Badge variant="info" size="sm">۷ روز گذشته</Badge>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* KPI cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((kpi) => (
            <div key={kpi.label} className="bg-surface border border-border rounded-3xl p-5">
              <div className={`${kpi.color} mb-2`}>{kpi.icon}</div>
              <div className="text-2xl font-bold">{kpi.value}</div>
              <div className="text-xs text-text-muted mt-1">{kpi.label}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Revenue bar chart */}
          <div className="bg-surface border border-border rounded-3xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-bold">درآمد روزانه</h3>
              <Badge variant="success" size="sm">{formatToman(data.revenueByDay.reduce((s, d) => s + d.value, 0))}</Badge>
            </div>
            <BarChart data={data.revenueByDay} />
          </div>

          {/* Category donut */}
          <div className="bg-surface border border-border rounded-3xl p-6">
            <h3 className="font-bold mb-5">درخواست بر اساس دسته‌بندی</h3>
            <DonutChart data={data.requestsByCategory} />
          </div>
        </div>

        {/* Conversion funnel */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-bold">قیف تبدیل</h3>
            <span className="text-xs text-text-muted">از بازدید تا تکمیل سرویس</span>
          </div>
          <FunnelChart data={data.funnel} />
        </div>
      </main>
    </div>
  );
}
