"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {ArrowRight, CheckCircle, Download, Globe, History, Monitor, ScrollText, Search, XCircle} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatJalaliDateTime, formatRelativeTime } from "@/core/utils/jalali";

interface ActivityLog {
  id: string;
  userName: string;
  roleName: string;
  action: string;
  module: string;
  ipAddress: string | null;
  browser?: string | null;
  os?: string | null;
  result: "success" | "failure";
  createdAt: string;
}

const moduleLabels: Record<string, string> = {
  users: "کاربران",
  specialists: "متخصصین",
  finance: "مالی",
  requests: "درخواست‌ها",
  support: "پشتیبانی",
  system: "سیستم",
  staff: "کاربران داخلی",
  roles: "نقش‌ها",
};

const MOCK_LOGS: ActivityLog[] = [
  { id: "1", userName: "مدیر ارشد", roleName: "مدیر ارشد", action: "تغییر درصد کمیسیون از ۸٪ به ۱۰٪", module: "finance", ipAddress: "185.143.72.10", browser: "Chrome", os: "Windows 10/11", result: "success", createdAt: new Date(Date.now() - 1800000).toISOString() },
  { id: "2", userName: "پشتیبان علی", roleName: "پشتیبان", action: "بستن تیکت TIC-003 بعد از پاسخ", module: "support", ipAddress: "185.143.72.22", browser: "Firefox", os: "Linux", result: "success", createdAt: new Date(Date.now() - 3600000).toISOString() },
  { id: "3", userName: "مدیر مالی", roleName: "مدیر مالی", action: "تایید تسویه SET-045 به مبلغ ۴۰۵,۰۰۰ تومان", module: "finance", ipAddress: "185.143.72.31", browser: "Safari", os: "macOS", result: "success", createdAt: new Date(Date.now() - 7200000).toISOString() },
  { id: "4", userName: "ناظر سیستم", roleName: "ناظر", action: "تلاش برای دسترسی به مدیریت کارکنان", module: "staff", ipAddress: "185.143.72.45", browser: "Chrome", os: "Android", result: "failure", createdAt: new Date(Date.now() - 10800000).toISOString() },
  { id: "5", userName: "مدیر ارشد", roleName: "مدیر ارشد", action: "تایید احراز هویت متخصص «سارا احمدی»", module: "specialists", ipAddress: "185.143.72.10", browser: "Chrome", os: "Windows 10/11", result: "success", createdAt: new Date(Date.now() - 14400000).toISOString() },
  { id: "6", userName: "پشتیبان علی", roleName: "پشتیبان", action: "پاسخ به اختلاف DSP-002 و درخواست مدارک تکمیلی", module: "requests", ipAddress: "185.143.72.22", browser: "Firefox", os: "Linux", result: "success", createdAt: new Date(Date.now() - 21600000).toISOString() },
  { id: "7", userName: "مدیر ارشد", roleName: "مدیر ارشد", action: "ایجاد نقش سفارشی «حسابرس داخلی»", module: "roles", ipAddress: "185.143.72.10", browser: "Edge", os: "Windows 10/11", result: "success", createdAt: new Date(Date.now() - 86400000).toISOString() },
  { id: "8", userName: "مدیر مالی", roleName: "مدیر مالی", action: "صدور خروجی CSV تراکنش‌های مرداد", module: "finance", ipAddress: "185.143.72.31", browser: "Safari", os: "macOS", result: "success", createdAt: new Date(Date.now() - 90000000).toISOString() },
];

export default function ActivityLogPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");

  useEffect(() => {
    fetch("/api/admin/activity-log")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data.logs.length > 0) setLogs(d.data.logs);
        else setLogs(MOCK_LOGS);
      })
      .catch(() => setLogs(MOCK_LOGS))
      .finally(() => setLoading(false));
  }, []);

  const modules = Array.from(new Set(logs.map((l) => l.module)));

  const filtered = logs.filter((log) => {
    if (moduleFilter && log.module !== moduleFilter) return false;
    if (search && !log.userName.includes(search) && !log.action.includes(search) && !log.roleName.includes(search)) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">گزارش فعالیت مدیران</h1>
          </div>
          <a href="/api/admin/activity-log/export">
            <Button variant="outline" size="sm">
              <Download size={14} />
              خروجی CSV
            </Button>
          </a>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input placeholder="جستجو (کاربر، عملیات، نقش)..." value={search} onChange={(e) => setSearch(e.target.value)} icon={<Search size={16} />} />
          <SearchPicker
            options={modules.map((m) => ({ id: m, label: moduleLabels[m] || m }))}
            value={moduleFilter}
            onChange={(opt) => setModuleFilter(opt?.id || "")}
            placeholder="فیلتر بر اساس بخش"
          />
        </div>

        {loading ? (
          <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<ScrollText size={40} />} title="فعالیتی یافت نشد" description="فیلترها را تغییر دهید" />
        ) : (
          <div className="bg-surface border border-border rounded-3xl p-6">
            <div className="space-y-0">
              {filtered.map((log, i) => (
                <div key={log.id} className="flex gap-4">
                  {/* Timeline rail */}
                  <div className="flex flex-col items-center">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      log.result === "success" ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                    }`}>
                      {log.result === "success" ? <CheckCircle size={18} /> : <XCircle size={18} />}
                    </div>
                    {i < filtered.length - 1 && <div className="w-px flex-1 bg-surface-hover my-1" />}
                  </div>

                  {/* Content */}
                  <div className="flex-1 pb-6">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-bold text-sm">{log.userName}</span>
                      <Badge variant="info" size="sm">{log.roleName}</Badge>
                      <Badge variant="default" size="sm">{moduleLabels[log.module] || log.module}</Badge>
                    </div>
                    <p className="text-sm text-text-secondary leading-relaxed mb-2">{log.action}</p>
                    <div className="flex items-center gap-4 text-[10px] text-text-faint flex-wrap font-mono">
                      <span>{log.ipAddress || "IP نامشخص"}</span>
                      <span className="flex items-center gap-1"><Globe size={10} />{log.browser || "-"}</span>
                      <span className="flex items-center gap-1"><Monitor size={10} />{log.os || "-"}</span>
                      <span>{formatJalaliDateTime(log.createdAt)}</span>
                      <span>{formatRelativeTime(log.createdAt)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
