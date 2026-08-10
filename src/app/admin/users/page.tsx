"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Search, Users, CheckCircle, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";

// ─── KARIXO ADMIN USERS (final completion) ──────────────────────────────────
// Real user registry from PostgreSQL (GET /api/admin/users).

interface AdminUser {
  id: string;
  phone: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  role: string;
  isActive: boolean;
  isVerified: boolean;
  avatarUrl: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

const roleLabels: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  client: { label: "مشتری", variant: "info" },
  specialist: { label: "متخصص", variant: "success" },
  moderator: { label: "مدیر محتوا", variant: "warning" },
  support_agent: { label: "پشتیبان", variant: "default" },
  financial_manager: { label: "مدیر مالی", variant: "warning" },
  admin: { label: "مدیر", variant: "danger" },
  super_admin: { label: "مدیر ارشد", variant: "danger" },
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    fetch(`/api/admin/users?${params.toString()}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setUsers(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search]);

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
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

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام، نام خانوادگی یا شماره..."
              className="w-full bg-surface border border-border rounded-xl pr-9 pl-3 py-2 text-sm outline-none focus:border-accent"
            />
          </div>
          <Badge variant="info" size="sm">{users.length.toLocaleString("fa-IR")} کاربر</Badge>
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : users.length === 0 ? (
          <EmptyState icon={<Users size={40} />} title="کاربری یافت نشد" description="عبارت جستجو را تغییر دهید" />
        ) : (
          <div className="bg-surface border border-border rounded-3xl overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">کاربر</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">شماره</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">نقش</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">وضعیت</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">عضویت</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">آخرین ورود</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const role = roleLabels[u.role] || { label: u.role, variant: "default" as const };
                  return (
                    <tr key={u.id} className="border-b border-border hover:bg-[#1c1c1f]">
                      <td className="px-4 py-3">
                        <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3 hover:text-accent">
                          <div className="w-9 h-9 rounded-full bg-accent/15 flex items-center justify-center text-accent font-bold text-sm shrink-0">
                            {u.firstName?.[0] || "ک"}
                          </div>
                          <div>
                            <div className="font-medium">{u.firstName} {u.lastName}</div>
                            <div className="text-[10px] text-text-muted font-mono">{u.id}</div>
                          </div>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-text-secondary font-mono text-xs" dir="ltr">{u.phone}</td>
                      <td className="px-4 py-3">
                        <Badge variant={role.variant} size="sm">{role.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`flex items-center gap-1 text-xs ${u.isActive ? "text-success" : "text-danger"}`}>
                          {u.isActive ? <CheckCircle size={13} /> : <XCircle size={13} />}
                          {u.isActive ? "فعال" : "غیرفعال"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-text-secondary font-mono text-xs">{formatJalaliDate(u.createdAt)}</td>
                      <td className="px-4 py-3 text-text-secondary font-mono text-xs">
                        {u.lastLoginAt ? formatJalaliDate(u.lastLoginAt) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
