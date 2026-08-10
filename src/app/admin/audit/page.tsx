"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, Shield, User, DollarSign, Settings } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";

const MOCK_LOGS = [
  { id: "1", user: "مدیر سیستم", action: "تغییر درصد کمیسیون", oldValue: "8%", newValue: "10%", entityType: "settings", ip: "192.168.1.1", date: "1404/02/10 14:32" },
  { id: "2", user: "مدیر سیستم", action: "تایید متخصص", oldValue: null, newValue: "spc_004", entityType: "specialist", ip: "192.168.1.1", date: "1404/02/10 13:15" },
  { id: "3", user: "پشتیبان علی", action: "بستن تیکت", oldValue: "open", newValue: "resolved", entityType: "ticket", ip: "192.168.1.5", date: "1404/02/10 12:00" },
  { id: "4", user: "مدیر مالی", action: "بازگشت وجه", oldValue: null, newValue: "450,000 تومان", entityType: "transaction", ip: "192.168.1.3", date: "1404/02/09 18:22" },
  { id: "5", user: "مدیر سیستم", action: "مسدود کاربر", oldValue: "active", newValue: "blocked", entityType: "user", ip: "192.168.1.1", date: "1404/02/09 15:10" },
  { id: "6", user: "مدیر سیستم", action: "فعال‌سازی قابلیت", oldValue: "false", newValue: "true", entityType: "feature_flag", ip: "192.168.1.1", date: "1404/02/09 10:05" },
];

const entityIcons: Record<string, { icon: React.ReactNode; color: string }> = {
  settings: { icon: <Settings size={14} />, color: "text-accent" },
  specialist: { icon: <User size={14} />, color: "text-success" },
  user: { icon: <User size={14} />, color: "text-warning" },
  transaction: { icon: <DollarSign size={14} />, color: "text-warning" },
  ticket: { icon: <Shield size={14} />, color: "text-text-secondary" },
  feature_flag: { icon: <Settings size={14} />, color: "text-accent" },
};

export default function AuditLogPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filtered = MOCK_LOGS.filter((l) => l.user.includes(search) || l.action.includes(search));

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">گزارش رویدادها</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6">
          <Input
            placeholder="جستجو در رویدادها..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            icon={<Search size={18} />}
            className="max-w-md"
          />
        </div>

        <div className="bg-surface border border-border rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">کاربر</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">اقدام</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">مقدار قبلی</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">مقدار جدید</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">IP</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">زمان</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((log) => {
                  const entity = entityIcons[log.entityType] || { icon: <Shield size={14} />, color: "text-text-secondary" };
                  return (
                    <tr key={log.id} className="border-b border-border hover:bg-[#1c1c1f]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className={entity.color}>{entity.icon}</span>
                          <span className="font-medium">{log.user}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">{log.action}</td>
                      <td className="px-4 py-3 text-xs text-text-muted font-mono">{log.oldValue || "-"}</td>
                      <td className="px-4 py-3 text-xs font-mono text-success">{log.newValue || "-"}</td>
                      <td className="px-4 py-3 text-xs text-text-muted font-mono">{log.ip}</td>
                      <td className="px-4 py-3 text-xs text-text-secondary font-mono">{log.date}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-6">
          <Pagination current={page} total={filtered.length} perPage={10} onChange={setPage} />
        </div>
      </div>
    </div>
  );
}
