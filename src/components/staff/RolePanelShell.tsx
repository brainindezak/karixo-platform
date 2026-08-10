"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { KpiCard, type KpiTone } from "@/components/staff/KpiCard";
import { StaffNotificationBell } from "@/components/staff/StaffNotificationBell";
import { formatJalaliLong } from "@/core/utils/jalali";

export interface PanelNavItem {
  href: string;
  label: string;
  icon: ReactNode;
  /** Optional external module the item points at. */
  external?: boolean;
}

interface Kpi {
  label: string;
  value: string;
  tone: KpiTone;
  hint?: string;
}

interface RolePanelShellProps {
  roleKey: string;
  roleLabel: string;
  title: string;
  subtitle: string;
  navItems: PanelNavItem[];
  /** Extra sections rendered under the KPI grid. */
  children?: ReactNode;
  accent?: "blue" | "green" | "amber" | "purple" | "red";
}

const accentBadge: Record<string, "info" | "success" | "warning" | "accent" | "danger"> = {
  blue: "info",
  green: "success",
  amber: "warning",
  purple: "accent",
  red: "danger",
};

/**
 * Shared chrome for every role-specific staff panel.
 * Handles auth-scoped KPIs, notifications, loading / error / empty states.
 */
export function RolePanelShell({
  roleKey,
  roleLabel,
  title,
  subtitle,
  navItems,
  children,
  accent = "blue",
}: RolePanelShellProps) {
  const pathname = usePathname();
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchDashboard = useCallback(async () => {
    const res = await fetch(`/api/staff/dashboard?role=${roleKey}`, { cache: "no-store" });
    return res.json();
  }, [roleKey]);

  // Refresh entry point for the retry / refresh buttons.
  const loadKpis = async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchDashboard();
      if (data.success) setKpis(data.data.kpis);
      else setError(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchDashboard()
      .then((data: { success: boolean; data?: { kpis?: Kpi[] } }) => {
        if (!active) return;
        if (data.success) setKpis(data.data?.kpis ?? []);
        else setError(true);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchDashboard]);

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="text-accent text-xl font-black shrink-0">کاریکسو</Link>
            <span className="text-text-faint">|</span>
            <span className="text-sm text-text-secondary truncate">{title}</span>
            <Badge variant={accentBadge[accent]} size="sm">{roleLabel}</Badge>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StaffNotificationBell roleKey={roleKey} />
            <Link href="/">
              <Button variant="ghost" size="sm">سایت</Button>
            </Link>
            <Link href="/login">
              <Button variant="ghost" size="sm">خروج</Button>
            </Link>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside className="hidden lg:block w-60 min-h-[calc(100vh-64px)] border-l border-surface bg-bg p-4 shrink-0">
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href as never}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm transition-all ${
                    active
                      ? "bg-surface text-text"
                      : "text-text-secondary hover:text-text hover:bg-surface"
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-6 py-8 space-y-8 max-w-[1200px]">
          {/* Panel header */}
          <div className="bg-surface border border-border rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold mb-1">{title}</h1>
              <p className="text-sm text-text-secondary">{subtitle}</p>
            </div>
            <span className="text-xs text-text-muted">{formatJalaliLong(new Date())}</span>
          </div>

          {/* KPI grid: loading / error / empty / data */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">شاخص‌های نقش شما</h2>
              <Button variant="ghost" size="sm" onClick={loadKpis} loading={loading}>
                <RefreshCcw size={14} />
                به‌روزرسانی
              </Button>
            </div>

            {loading ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 w-full rounded-3xl" />
                ))}
              </div>
            ) : error ? (
              <div className="bg-danger/10 border border-danger/20 rounded-3xl p-6 flex items-center gap-3">
                <AlertTriangle size={20} className="text-danger shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-bold">خطا در دریافت شاخص‌ها</p>
                  <p className="text-xs text-text-secondary mt-0.5">لطفا دوباره تلاش کنید.</p>
                </div>
                <Button variant="outline" size="sm" onClick={loadKpis}>تلاش مجدد</Button>
              </div>
            ) : kpis.length === 0 ? (
              <EmptyState icon="📊" title="شاخصی برای نمایش نیست" description="هنوز داده‌ای برای این نقش ثبت نشده است" />
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                {kpis.map((kpi) => (
                  <KpiCard key={kpi.label} label={kpi.label} value={kpi.value} tone={kpi.tone} hint={kpi.hint} />
                ))}
              </div>
            )}
          </section>

          {children}
        </main>
      </div>
    </div>
  );
}
