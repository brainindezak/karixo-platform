"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, ArrowRight, MoreVertical, Shield, Ban, Trash2, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";

const MOCK_USERS = [
  { id: "usr_client_1", phone: "09123456789", name: "علی محمدی", role: "client", status: "active", registeredAt: "1404/01/15", requests: 12 },
  { id: "usr_specialist_1", phone: "09123456780", name: "حسین رضایی", role: "specialist", status: "active", registeredAt: "1404/01/10", requests: 0 },
  { id: "usr_admin_1", phone: "09123456781", name: "مدیر سیستم", role: "admin", status: "active", registeredAt: "1404/01/01", requests: 0 },
  { id: "usr_client_2", phone: "09356789012", name: "مریم حسینی", role: "client", status: "active", registeredAt: "1404/02/01", requests: 5 },
  { id: "usr_specialist_2", phone: "09367890123", name: "سارا احمدی", role: "specialist", status: "pending_verification", registeredAt: "1404/02/05", requests: 0 },
  { id: "usr_client_3", phone: "09189012345", name: "رضا کریمی", role: "client", status: "blocked", registeredAt: "1403/12/20", requests: 3 },
];

const roleLabels: Record<string, string> = {
  client: "مشتری",
  specialist: "متخصص",
  admin: "مدیر",
  moderator: "ناظم",
  support_agent: "پشتیبان",
  financial_manager: "مدیر مالی",
};

export default function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filtered = MOCK_USERS.filter(
    (u) =>
      u.name.includes(search) || u.phone.includes(search) || u.role.includes(search)
  );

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
            <h1 className="font-bold">مدیریت کاربران</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center gap-4 mb-6">
          <div className="flex-1 max-w-md">
            <Input
              placeholder="جستجوی کاربر (نام، شماره، نقش)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={18} />}
            />
          </div>
        </div>

        <div className="bg-surface border border-border rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">کاربر</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">شماره</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">نقش</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">وضعیت</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">تاریخ ثبت‌نام</th>
                  <th className="text-right px-4 py-4 font-medium text-text-secondary">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => (
                  <tr key={user.id} className="border-b border-border hover:bg-[#1c1c1f] transition-colors">
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-accent text-xs font-bold">
                          {user.name[0]}
                        </div>
                        <span className="font-medium">{user.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-text-secondary">{user.phone}</td>
                    <td className="px-4 py-4">
                      <Badge variant={user.role === "admin" ? "danger" : user.role === "specialist" ? "info" : "default"}>
                        {roleLabels[user.role] || user.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-4">
                      <Badge
                        variant={
                          user.status === "active" ? "success" : user.status === "blocked" ? "danger" : "warning"
                        }
                      >
                        {user.status === "active" ? "فعال" : user.status === "blocked" ? "مسدود" : "در انتظار"}
                      </Badge>
                    </td>
                    <td className="px-4 py-4 text-text-secondary">{user.registeredAt}</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-1">
                        <Link
                          href={`/admin/users/${user.id}`}
                          className="p-1.5 rounded-lg hover:bg-surface-hover text-text-secondary hover:text-text transition-colors"
                          title="مشاهده و مدیریت"
                        >
                          <Search size={14} />
                        </Link>
                        <button className="p-1.5 rounded-lg hover:bg-surface-hover text-text-secondary hover:text-danger transition-colors" title="مسدود">
                          <Ban size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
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
