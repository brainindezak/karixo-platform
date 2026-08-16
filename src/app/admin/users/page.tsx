"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Search, Users, CheckCircle, XCircle, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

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
  client: { label: "کارفرما", variant: "info" },
  specialist: { label: "متخصص", variant: "success" },
  moderator: { label: "مدیر محتوا", variant: "warning" },
  support_agent: { label: "پشتیبان", variant: "default" },
  financial_manager: { label: "مدیر مالی", variant: "warning" },
  admin: { label: "مدیر سیستم", variant: "danger" },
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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>پنل مدیریت</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <h1 className="font-bold text-sm text-white">مدیریت کاربران و سطوح دسترسی</h1>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="flex items-center justify-between gap-3 flex-wrap bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام، نام خانوادگی یا شماره..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pr-9 pl-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500"
            aria-label="جستجوی نام، نام خانوادگی یا شماره" />
          </div>
          <Badge variant="info" size="sm">{users.length.toLocaleString("fa-IR")} کاربر ثبت شده</Badge>
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : users.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState icon={<Users size={40} className="text-zinc-600" />} title="کاربری با این مشخصات یافت نشد" />
          </div>
        ) : (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-x-auto shadow-xl">
            <table className="w-full text-xs min-w-[760px]">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/80 text-zinc-400">
                  <th className="text-right px-4 py-3.5 font-medium">کاربر</th>
                  <th className="text-right px-4 py-3.5 font-medium">شماره موبایل</th>
                  <th className="text-right px-4 py-3.5 font-medium">نقش کاربری</th>
                  <th className="text-right px-4 py-3.5 font-medium">وضعیت حساب</th>
                  <th className="text-right px-4 py-3.5 font-medium">تاریخ عضویت</th>
                  <th className="text-right px-4 py-3.5 font-medium">آخرین فعالیت</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const role = roleLabels[u.role] || { label: u.role, variant: "default" as const };
                  return (
                    <tr key={u.id} className="border-b border-zinc-800/60 hover:bg-zinc-900/80 transition-colors">
                      {/* The link inside is named by the user's name text. */}
                      {/* eslint-disable-next-line jsx-a11y/control-has-associated-label */}
                      <td className="px-4 py-3.5">
                        <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3 hover:text-blue-400">
                          <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-xs shrink-0">
                            {u.firstName?.[0] || "ک"}
                          </div>
                          <div>
                            <div className="font-bold text-white text-xs">{u.firstName} {u.lastName}</div>
                            <div className="text-[10px] text-zinc-500" dir="ltr">{u.id}</div>
                          </div>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-zinc-300" dir="ltr">{u.phone}</td>
                      <td className="px-4 py-3.5">
                        <Badge variant={role.variant} size="sm">{role.label}</Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1 text-xs font-bold ${u.isActive ? "text-emerald-400" : "text-red-400"}`}>
                          {u.isActive ? <CheckCircle size={13} /> : <XCircle size={13} />}
                          {u.isActive ? "فعال" : "مسدود"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-zinc-400">{formatJalaliDate(u.createdAt)}</td>
                      <td className="px-4 py-3.5 text-zinc-400">
                        {u.lastLoginAt ? formatJalaliDate(u.lastLoginAt) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
