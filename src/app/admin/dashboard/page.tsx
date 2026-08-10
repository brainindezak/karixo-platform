"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  UserCheck,
  FileText,
  DollarSign,
  AlertCircle,
  TrendingUp,
  Settings,
  Shield,
  ShieldCheck,
  BarChart3,
  MessageSquare,
  Clock,
  Activity,
  Database,
  HardDrive,
  Mail,
  Phone,
  Server,
  Layers,
  UserCog,
  Lock,
  History,
  ChevronLeft,
  CheckCircle,
  Bell,
  Wrench,
  CreditCard,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ToastContainer } from "@/components/ui/Toast";
import { formatJalaliLong, formatRelativeTime, formatToman } from "@/core/utils/jalali";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";

interface DashboardData {
  kpis: {
    totalUsers: number;
    activeSpecialists: number;
    activeRequests: number;
    totalRevenue: number;
    totalCommission: number;
    pendingSettlements: number;
    openDisputes: number;
    pendingVerifications: number;
  };
  charts: {
    revenueTrend: { label: string; value: number }[];
    requestTrend: { label: string; value: number }[];
    userGrowth: { label: string; value: number }[];
    conversion: { label: string; value: number }[];
  };
  recentActivity: { id: string; title: string; detail: string; at: string; type: string }[];
  urgentActions: {
    pendingVerifications: number;
    openDisputes: number;
    pendingSettlements: number;
    unansweredTickets: number;
  };
  systemHealth: Record<string, { ok: boolean; label: string; latencyMs?: number }>;
}

function MiniBarChart({ data, color = "#3b82f6", moneyFormat }: { data: { label: string; value: number }[]; color?: string; moneyFormat?: boolean }) {
  const max = Math.max(...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2 h-32" dir="rtl">
      {data.map((point) => (
        <div key={point.label} className="flex-1 flex flex-col items-center gap-1.5 group">
          <span className="text-[9px] text-text-muted opacity-0 group-hover:opacity-100 transition-opacity">
            {moneyFormat ? `${(point.value / 1000000).toFixed(0)}M` : point.value.toLocaleString("fa-IR")}
          </span>
          <div className="w-full flex items-end" style={{ height: "90px" }}>
            <div
              className="w-full rounded-t-lg transition-all group-hover:opacity-80"
              style={{ height: `${(point.value / max) * 100}%`, background: `linear-gradient(to top, ${color}, ${color}99)` }}
            />
          </div>
          <span className="text-[9px] text-text-secondary whitespace-nowrap">{point.label}</span>
        </div>
      ))}
    </div>
  );
}

const activityIcons: Record<string, React.ReactNode> = {
  specialist: <Wrench size={16} />,
  service: <CheckCircle size={16} />,
  payment: <CreditCard size={16} />,
  dispute: <AlertTriangle size={16} />,
  verification: <ShieldCheck size={16} />,
};

export default function AdminDashboard() {
  const router = useRouter();
  const session = useCurrentUser();

  const handleLogout = () => {
    session.logout();
    // Mission rule: logout always lands on the public landing page.
    router.push("/");
  };
  const [data, setData] = useState<DashboardData | null>(null);

  useEffect(() => {
    fetch("/api/admin/dashboard")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setData(d.data);
      });
  }, []);

  const adminLinks = [
    { href: "/admin/users", label: "مدیریت کاربران", desc: "جستجو، ویرایش و مسدودسازی کاربران", icon: <Users size={20} />, color: "text-accent" },
    { href: "/admin/specialists", label: "مدیریت متخصصین", desc: "بررسی مدارک و تایید متخصصین", icon: <UserCheck size={20} />, color: "text-success" },
    { href: "/admin/analytics", label: "تحلیل کسب‌وکار", desc: "نمودار درآمد، قیف تبدیل و KPIها", icon: <BarChart3 size={20} />, color: "text-[#a855f7]" },
    { href: "/admin/finance", label: "مدیریت مالی", desc: "کمیسیون، تسویه و تراکنش‌ها", icon: <DollarSign size={20} />, color: "text-warning" },
    { href: "/admin/disputes", label: "مدیریت اختلافات", desc: "بررسی و حل اختلافات", icon: <AlertCircle size={20} />, color: "text-danger" },
    { href: "/admin/tickets", label: "مدیریت تیکت‌ها", desc: "پشتیبانی، شکایات و مکالمات", icon: <MessageSquare size={20} />, color: "text-accent" },
    { href: "/admin/services", label: "مدیریت خدمات", desc: "دسته‌بندی‌ها، خدمات و ویژگی‌ها", icon: <Layers size={20} />, color: "text-success" },
    { href: "/admin/settings", label: "تنظیمات سیستم", desc: "تنظیمات پلتفرم و قوانین", icon: <Settings size={20} />, color: "text-text-secondary" },
    { href: "/admin/features", label: "مدیریت قابلیت‌ها", desc: "فعال/غیرفعال کردن Feature Flags", icon: <BarChart3 size={20} />, color: "text-accent" },
    { href: "/admin/reports/finance", label: "گزارشات مالی", desc: "تراکنش‌ها، تسویه‌ها و گزارشات CSV", icon: <BarChart3 size={20} />, color: "text-warning" },
    { href: "/admin/system-users", label: "کاربران داخلی", desc: "مدیریت کارکنان، نقش‌ها و نشست‌ها", icon: <UserCog size={20} />, color: "text-[#a855f7]" },
    { href: "/admin/roles", label: "مدیریت نقش‌ها", desc: "ایجاد و ویرایش نقش و تخصیص مجوز", icon: <ShieldCheck size={20} />, color: "text-accent" },
    { href: "/admin/permissions", label: "مدیریت مجوزها", desc: "مشاهده و تخصیص Permissionهای سیستم", icon: <Lock size={20} />, color: "text-warning" },
    { href: "/admin/activity-log", label: "فعالیت مدیران", desc: "Timeline عملیات کارکنان داخلی", icon: <History size={20} />, color: "text-success" },
    { href: "/admin/system", label: "سلامت سیستم", desc: "وضعیت API، دیتابیس و سرویس‌ها", icon: <Shield size={20} />, color: "text-success" },
    { href: "/admin/audit", label: "گزارش رویدادها", desc: "مشاهده لاگ فعالیت‌ها", icon: <Shield size={20} />, color: "text-text-secondary" },
  ];

  // Dedicated workspaces, each scoped to a single staff role.
  const rolePanels = [
    { href: "/super-admin", label: "پنل مدیر ارشد", desc: "امنیت، پشتیبان‌گیری و کنترل کامل سیستم", icon: <ShieldCheck size={20} />, color: "text-danger" },
    { href: "/finance", label: "پنل مدیر مالی", desc: "Escrow، تسویه، کمیسیون و کدهای تخفیف", icon: <DollarSign size={20} />, color: "text-warning" },
    { href: "/support/desk", label: "میز کار پشتیبانی", desc: "تیکت‌ها، پاسخ آماده و انتقال درخواست", icon: <MessageSquare size={20} />, color: "text-accent" },
    { href: "/moderator", label: "پنل ناظر", desc: "تایید مدارک، گزارش تخلف و تعلیق محتوا", icon: <UserCheck size={20} />, color: "text-[#a855f7]" },
  ];

  const healthIcons: Record<string, React.ReactNode> = {
    api: <Activity size={16} />,
    database: <Database size={16} />,
    storage: <HardDrive size={16} />,
    sms: <Phone size={16} />,
    email: <Mail size={16} />,
    cache: <Server size={16} />,
    queue: <Layers size={16} />,
  };
  const healthLabels: Record<string, string> = {
    api: "API",
    database: "پایگاه داده",
    storage: "فضای ذخیره‌سازی",
    sms: "سرویس پیامک",
    email: "سرویس ایمیل",
    cache: "Cache",
    queue: "Queue",
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-accent text-xl font-black">کاریکسو</Link>
            <span className="text-text-faint">|</span>
            <span className="text-sm text-text-secondary">پنل مدیریت</span>
            <Badge variant="danger" size="sm">مدیر ارشد</Badge>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/notifications">
              <Button variant="ghost" size="sm">
                <Bell size={16} />
              </Button>
            </Link>
            <Link href="/">
              <Button variant="ghost" size="sm">مشاهده سایت</Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              خروج
            </Button>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside className="hidden lg:block w-64 min-h-[calc(100vh-64px)] border-l border-surface bg-bg p-4 shrink-0">
          <nav className="space-y-1">
            {adminLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-text-secondary hover:text-text hover:bg-surface transition-all"
              >
                <span className={link.color}>{link.icon}</span>
                {link.label}
              </Link>
            ))}
          </nav>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-6 py-8 space-y-8 max-w-[1300px]">
          {/* ۱. هدر داشبورد */}
          <div className="bg-surface border border-border rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold mb-1">سلام، مدیر گرامی</h1>
              <p className="text-sm text-text-secondary">{formatJalaliLong(new Date())}</p>
            </div>
            <Badge variant={data?.systemHealth?.database?.ok === false ? "danger" : "success"} className="self-start sm:self-center px-4 py-2">
              <CheckCircle size={14} className="ml-1" />
              {data?.systemHealth?.database?.ok === false ? "اختلال در برخی سرویس‌ها" : "همه سرویس‌ها سالم هستند"}
            </Badge>
          </div>

          {/* ۲. کارت‌های آماری KPI */}
          <section>
            <h2 className="text-lg font-bold mb-4">شاخص‌های کلیدی</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {data && [
                { label: "کل کاربران", value: data.kpis.totalUsers.toLocaleString("fa-IR"), icon: <Users size={22} />, color: "text-accent", bg: "bg-accent/10" },
                { label: "متخصصین فعال", value: data.kpis.activeSpecialists.toLocaleString("fa-IR"), icon: <UserCheck size={22} />, color: "text-success", bg: "bg-success/10" },
                { label: "درخواست‌های فعال", value: data.kpis.activeRequests.toLocaleString("fa-IR"), icon: <FileText size={22} />, color: "text-warning", bg: "bg-warning/10" },
                { label: "درآمد کل", value: `${(data.kpis.totalRevenue / 1000000).toLocaleString("fa-IR")}M تومان`, icon: <DollarSign size={22} />, color: "text-success", bg: "bg-success/10" },
                { label: "کمیسیون پلتفرم", value: `${(data.kpis.totalCommission / 1000000).toLocaleString("fa-IR")}M تومان`, icon: <TrendingUp size={22} />, color: "text-accent", bg: "bg-accent/10" },
                { label: "تسویه‌های در انتظار", value: data.kpis.pendingSettlements.toLocaleString("fa-IR"), icon: <Clock size={22} />, color: "text-warning", bg: "bg-warning/10" },
                { label: "اختلافات باز", value: data.kpis.openDisputes.toLocaleString("fa-IR"), icon: <AlertCircle size={22} />, color: "text-danger", bg: "bg-danger/10" },
                { label: "احرازهای در انتظار", value: data.kpis.pendingVerifications.toLocaleString("fa-IR"), icon: <ShieldCheck size={22} />, color: "text-[#a855f7]", bg: "bg-[#a855f7]/10" },
              ].map((stat, i) => (
                <div key={i} className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all">
                  <div className={`w-10 h-10 rounded-2xl ${stat.bg} flex items-center justify-center ${stat.color} mb-3`}>
                    {stat.icon}
                  </div>
                  <div className="text-xl font-bold">{stat.value}</div>
                  <div className="text-xs text-text-muted mt-1">{stat.label}</div>
                </div>
              ))}
            </div>
          </section>

          {/* ۳. نمودارهای کسب‌وکار */}
          <section>
            <h2 className="text-lg font-bold mb-4">نمودارهای کسب‌وکار</h2>
            {data && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-surface border border-border rounded-3xl p-6">
                  <h3 className="font-bold text-sm mb-4">روند درآمد (۶ ماه اخیر)</h3>
                  <MiniBarChart data={data.charts.revenueTrend} color="#22c55e" moneyFormat />
                </div>
                <div className="bg-surface border border-border rounded-3xl p-6">
                  <h3 className="font-bold text-sm mb-4">روند ثبت درخواست</h3>
                  <MiniBarChart data={data.charts.requestTrend} color="#3b82f6" />
                </div>
                <div className="bg-surface border border-border rounded-3xl p-6">
                  <h3 className="font-bold text-sm mb-4">رشد کاربران جدید</h3>
                  <MiniBarChart data={data.charts.userGrowth} color="#a855f7" />
                </div>
                <div className="bg-surface border border-border rounded-3xl p-6">
                  <h3 className="font-bold text-sm mb-4">نرخ تبدیل درخواست به خدمت</h3>
                  <div className="space-y-2 pt-1">
                    {data.charts.conversion.map((step, i) => {
                      const prev = i === 0 ? step.value : data.charts.conversion[i - 1].value;
                      const pct = Math.round((step.value / prev) * 100);
                      return (
                        <div key={step.label}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-text-secondary">{step.label}</span>
                            <span className="text-text-muted">
                              {step.value.toLocaleString("fa-IR")} {i > 0 && <span className="text-success">({pct.toLocaleString("fa-IR")}٪)</span>}
                            </span>
                          </div>
                          <div className="h-5 bg-bg rounded-lg overflow-hidden">
                            <div className="h-full rounded-lg bg-gradient-to-l from-warning to-warning/60" style={{ width: `${(step.value / data.charts.conversion[0].value) * 100}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ۴. فعالیت‌های اخیر */}
          <section>
            <h2 className="text-lg font-bold mb-4">فعالیت‌های اخیر</h2>
            <div className="bg-surface border border-border rounded-3xl p-6">
              <div className="space-y-4">
                {data?.recentActivity.map((item, i) => (
                  <div key={item.id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className="w-9 h-9 rounded-xl bg-bg border border-border flex items-center justify-center text-base shrink-0">
                        {activityIcons[item.type] || "📌"}
                      </div>
                      {i < (data.recentActivity.length - 1) && <div className="w-px flex-1 bg-surface-hover mt-2" />}
                    </div>
                    <div className="pb-1">
                      <div className="font-bold text-sm">{item.title}</div>
                      <div className="text-xs text-text-secondary mt-0.5">{item.detail}</div>
                      <div className="text-[10px] text-text-faint mt-1">{formatRelativeTime(item.at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ۵. اقدامات فوری */}
          <section>
            <h2 className="text-lg font-bold mb-4">اقدامات فوری</h2>
            {data && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: "متخصصین منتظر تایید", value: data.urgentActions.pendingVerifications, href: "/admin/specialists", color: "text-[#a855f7]", bg: "bg-[#a855f7]/10", icon: <ShieldCheck size={20} /> },
                  { label: "اختلافات باز", value: data.urgentActions.openDisputes, href: "/admin/disputes", color: "text-danger", bg: "bg-danger/10", icon: <AlertCircle size={20} /> },
                  { label: "تسویه‌های معلق", value: data.urgentActions.pendingSettlements, href: "/admin/finance", color: "text-warning", bg: "bg-warning/10", icon: <DollarSign size={20} /> },
                  { label: "تیکت‌های بدون پاسخ", value: data.urgentActions.unansweredTickets, href: "/admin/tickets", color: "text-accent", bg: "bg-accent/10", icon: <MessageSquare size={20} /> },
                ].map((item) => (
                  <Link key={item.label} href={item.href as never} className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all">
                    <div className={`w-10 h-10 rounded-2xl ${item.bg} flex items-center justify-center ${item.color} mb-3`}>
                      {item.icon}
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-2xl font-bold">{item.value.toLocaleString("fa-IR")}</div>
                      <ChevronLeft size={16} className="text-text-faint" />
                    </div>
                    <div className="text-xs text-text-muted mt-1">{item.label}</div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* ۶. سلامت سیستم */}
          <section>
            <h2 className="text-lg font-bold mb-4">سلامت سیستم</h2>
            <div className="bg-surface border border-border rounded-3xl p-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {data && Object.entries(data.systemHealth).map(([key, service]) => (
                  <div key={key} className="bg-bg border border-border rounded-2xl p-4 text-center">
                    <div className={`mx-auto w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${service.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                      {healthIcons[key]}
                    </div>
                    <div className="text-xs font-medium">{healthLabels[key] || key}</div>
                    <div className={`text-[10px] mt-1 ${service.ok ? "text-success" : "text-danger"}`}>
                      {service.label}
                    </div>
                    {service.latencyMs !== undefined && (
                      <div className="text-[9px] text-text-faint mt-0.5">{service.latencyMs}ms</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* پنل‌های اختصاصی نقش‌ها */}
          <section>
            <h2 className="text-lg font-bold mb-4">پنل‌های اختصاصی نقش‌ها</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {rolePanels.map((panel) => (
                <Link
                  key={panel.href}
                  href={panel.href as never}
                  className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                >
                  <div className={`w-11 h-11 rounded-2xl bg-bg flex items-center justify-center ${panel.color} mb-3`}>
                    {panel.icon}
                  </div>
                  <h3 className="font-bold text-sm">{panel.label}</h3>
                  <p className="text-xs text-text-muted mt-1 leading-relaxed">{panel.desc}</p>
                </Link>
              ))}
            </div>
          </section>

          {/* ۷. دسترسی سریع */}
          <section>
            <h2 className="text-lg font-bold mb-4">دسترسی سریع</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {adminLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all flex items-center gap-4"
                >
                  <div className={`w-12 h-12 rounded-2xl bg-bg flex items-center justify-center ${link.color}`}>
                    {link.icon}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">{link.label}</h3>
                    <p className="text-xs text-text-muted mt-0.5">{link.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
