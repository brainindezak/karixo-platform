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
  Bot,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ToastContainer } from "@/components/ui/Toast";
import { formatJalaliLong, formatRelativeTime } from "@/core/utils/jalali";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { playClickTick } from "@/core/sound/soundEngine";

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
  const max = Math.max(...data.map((d) => d.value)) || 1;
  return (
    <div className="flex items-end gap-2 h-32" dir="rtl">
      {data.map((point) => (
        <div key={point.label} className="flex-1 flex flex-col items-center gap-1.5 group">
          <span className="text-[9px] text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity">
            {moneyFormat ? `${(point.value / 1000000).toFixed(0)}M` : point.value.toLocaleString("fa-IR")}
          </span>
          <div className="w-full flex items-end" style={{ height: "90px" }}>
            <div
              className="w-full rounded-t-lg transition-all group-hover:opacity-80"
              style={{ height: `${(point.value / max) * 100}%`, background: `linear-gradient(to top, ${color}, ${color}99)` }}
            />
          </div>
          <span className="text-[9px] text-zinc-400 whitespace-nowrap">{point.label}</span>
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
    { href: "/admin/agent", label: "پایش ایجنت هوشمند", desc: "نظارت و داوری تصمیمات AI", icon: <Bot size={18} />, color: "text-cyan-400" },
    { href: "/admin/users", label: "مدیریت کاربران", desc: "جستجو و مدیریت کاربران", icon: <Users size={18} />, color: "text-blue-400" },
    { href: "/admin/specialists", label: "مدیریت متخصصین", desc: "بررسی مدارک و تایید", icon: <UserCheck size={18} />, color: "text-emerald-400" },
    { href: "/admin/analytics", label: "تحلیل کسب‌وکار", desc: "نمودار درآمد و KPIها", icon: <BarChart3 size={18} />, color: "text-purple-400" },
    { href: "/admin/finance", label: "مدیریت مالی", desc: "کمیسیون و تسویه‌ها", icon: <DollarSign size={18} />, color: "text-amber-400" },
    { href: "/admin/disputes", label: "مدیریت اختلافات", desc: "بررسی و حل دعاوی", icon: <AlertCircle size={18} />, color: "text-red-400" },
    { href: "/admin/tickets", label: "مدیریت تیکت‌ها", desc: "پشتیبانی و مکالمات", icon: <MessageSquare size={18} />, color: "text-cyan-400" },
    { href: "/admin/services", label: "مدیریت خدمات", desc: "دسته‌بندی‌ها و خدمات", icon: <Layers size={18} />, color: "text-emerald-400" },
    { href: "/admin/settings", label: "تنظیمات سیستم", desc: "قوانین و پارامترها", icon: <Settings size={18} />, color: "text-zinc-400" },
    { href: "/admin/system", label: "سلامت سرور و سرویس‌ها", desc: "وضعیت دیتابیس و پیامک", icon: <Shield size={18} />, color: "text-blue-400" },
  ];

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-white text-lg font-black tracking-tight flex items-center gap-2">
              <span className="text-blue-500">✦</span>
              کاریکسو
            </Link>
            <span className="text-zinc-700">|</span>
            <span className="text-xs font-medium text-zinc-400">مرکز فرماندهی مدیریت</span>
            <Badge variant="danger" size="sm">SUPER ADMIN</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/">
              <Button variant="ghost" size="sm" className="text-xs text-zinc-300">مشاهده سایت</Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-xs text-red-400 hover:bg-red-500/10">
              خروج
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 max-w-[1600px] mx-auto w-full">
        {/* Sidebar */}
        <aside className="hidden lg:block w-64 min-h-[calc(100vh-64px)] border-l border-zinc-800/80 bg-[#050507] p-4 shrink-0">
          <nav className="space-y-1">
            {adminLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={playClickTick}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-900/80 border border-transparent hover:border-zinc-800 transition-all"
              >
                <span className={link.color}>{link.icon}</span>
                {link.label}
              </Link>
            ))}
          </nav>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-8 space-y-8">
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-white mb-1">داشبورد مدیریت کل کاریکسو</h1>
              <p className="text-xs text-zinc-400">{formatJalaliLong(new Date())}</p>
            </div>
            <Badge variant={data?.systemHealth?.database?.ok === false ? "danger" : "success"} size="sm">
              <CheckCircle size={13} className="ml-1" />
              {data?.systemHealth?.database?.ok === false ? "اختلال در سرویس‌ها" : "همه سرویس‌ها فعال و پایدار"}
            </Badge>
          </div>

          {/* KPIs Grid */}
          <section>
            <h2 className="text-sm font-bold text-zinc-400 mb-3">شاخص‌های کلیدی عملکرد پلتفرم</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {data && [
                { label: "کل کاربران ثبت‌شده", value: data.kpis.totalUsers.toLocaleString("fa-IR"), icon: <Users size={18} />, color: "text-blue-400" },
                { label: "متخصصین فعال", value: data.kpis.activeSpecialists.toLocaleString("fa-IR"), icon: <UserCheck size={18} />, color: "text-emerald-400" },
                { label: "درخواست‌های باز", value: data.kpis.activeRequests.toLocaleString("fa-IR"), icon: <FileText size={18} />, color: "text-amber-400" },
                { label: "گردش مالی کل", value: `${(data.kpis.totalRevenue / 1000000).toLocaleString("fa-IR")}M تومان`, icon: <DollarSign size={18} />, color: "text-emerald-400" },
                { label: "کمیسیون پلتفرم", value: `${(data.kpis.totalCommission / 1000000).toLocaleString("fa-IR")}M تومان`, icon: <TrendingUp size={18} />, color: "text-blue-400" },
                { label: "تسویه‌های معلق", value: data.kpis.pendingSettlements.toLocaleString("fa-IR"), icon: <Clock size={18} />, color: "text-amber-400" },
                { label: "دعاوی و اختلافات", value: data.kpis.openDisputes.toLocaleString("fa-IR"), icon: <AlertCircle size={18} />, color: "text-red-400" },
                { label: "احراز هویت در انتظار", value: data.kpis.pendingVerifications.toLocaleString("fa-IR"), icon: <ShieldCheck size={18} />, color: "text-purple-400" },
              ].map((stat, i) => (
                <div key={i} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 hover:border-blue-500/40 transition-all card-lift">
                  <div className={`${stat.color} mb-2`}>{stat.icon}</div>
                  <div className="text-lg font-bold text-white">{stat.value}</div>
                  <div className="text-xs text-zinc-400 mt-0.5">{stat.label}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Charts */}
          {data && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5">
                <h3 className="font-bold text-xs text-zinc-300 mb-4">روند درآمد پلتفرم (۶ ماه گذشته)</h3>
                <MiniBarChart data={data.charts.revenueTrend} color="#22c55e" moneyFormat />
              </div>
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5">
                <h3 className="font-bold text-xs text-zinc-300 mb-4">روند ثبت درخواست‌های کاربران</h3>
                <MiniBarChart data={data.charts.requestTrend} color="#3b82f6" />
              </div>
            </section>
          )}

          {/* Urgent Actions */}
          {data && (
            <section>
              <h2 className="text-sm font-bold text-zinc-400 mb-3">اقدامات فوری و در انتظار تصمیم‌گیری</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: "متخصصین منتظر تایید", value: data.urgentActions.pendingVerifications, href: "/admin/specialists", color: "text-purple-400", icon: <ShieldCheck size={18} /> },
                  { label: "اختلافات و شکایات باز", value: data.urgentActions.openDisputes, href: "/admin/disputes", color: "text-red-400", icon: <AlertCircle size={18} /> },
                  { label: "تسویه‌های مالی معلق", value: data.urgentActions.pendingSettlements, href: "/admin/finance", color: "text-amber-400", icon: <DollarSign size={18} /> },
                  { label: "تیکت‌های بی‌پاسخ", value: data.urgentActions.unansweredTickets, href: "/admin/tickets", color: "text-cyan-400", icon: <MessageSquare size={18} /> },
                ].map((item) => (
                  <Link key={item.label} href={item.href as never} onClick={playClickTick} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 hover:border-blue-500/40 transition-all card-lift block">
                    <div className={`${item.color} mb-2`}>{item.icon}</div>
                    <div className="flex items-center justify-between">
                      <div className="text-2xl font-bold text-white">{item.value.toLocaleString("fa-IR")}</div>
                      <ChevronLeft size={16} className="text-zinc-500" />
                    </div>
                    <div className="text-xs text-zinc-400 mt-1">{item.label}</div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
