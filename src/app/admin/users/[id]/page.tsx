"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { ArrowRight, Ban, CheckCircle, Shield, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { showToast } from "@/components/ui/Toast";
import { formatToman, formatRelativeTime } from "@/core/utils/jalali";
import type { Role } from "@/core/auth/rbac";

interface AdminUser {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  role: Role;
  isActive: boolean;
  isVerified: boolean;
  registeredAt: string;
  totalRequests: number;
  totalSpent: number;
  lastLoginAt: string;
}

const roleOptions = [
  { id: "client", label: "مشتری" },
  { id: "specialist", label: "متخصص" },
  { id: "moderator", label: "ناظم" },
  { id: "support_agent", label: "پشتیبان" },
  { id: "financial_manager", label: "مدیر مالی" },
  { id: "admin", label: "مدیر" },
  { id: "super_admin", label: "مدیر ارشد" },
];

const roleLabels: Record<string, string> = {
  client: "مشتری",
  specialist: "متخصص",
  moderator: "ناظم",
  support_agent: "پشتیبان",
  financial_manager: "مدیر مالی",
  admin: "مدیر",
  super_admin: "مدیر ارشد",
};

export default function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedRole, setSelectedRole] = useState("");
  const [confirmAction, setConfirmAction] = useState<"block" | "activate" | null>(null);

  useEffect(() => {
    fetch(`/api/admin/users/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setUser(d.data);
          setSelectedRole(d.data.role);
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  const saveRole = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: selectedRole }),
      });
      const data = await res.json();
      if (res.ok) {
        setUser(data.data);
        showToast("success", `نقش کاربر به «${roleLabels[selectedRole]}» تغییر کرد`);
      } else {
        showToast("error", data.message || "خطا در تغییر نقش");
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    if (!user) return;
    const next = !user.isActive;
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: next }),
    });
    const data = await res.json();
    if (res.ok) {
      setUser(data.data);
      showToast(next ? "success" : "warning", next ? "کاربر فعال شد" : "کاربر مسدود شد");
    } else {
      showToast("error", data.message || "خطا");
    }
    setConfirmAction(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090b] p-6 max-w-4xl mx-auto">
        <Skeleton className="h-40 w-full rounded-3xl mb-6" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center flex-col gap-4">
        <span className="text-6xl">🔍</span>
        <p className="text-[#a1a1aa]">کاربر یافت نشد</p>
        <Link href="/admin/users"><Button>بازگشت</Button></Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/admin/users" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">جزئیات کاربر</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Profile header */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] flex items-center justify-center text-white text-2xl font-bold shrink-0">
              {user.firstName[0]}
            </div>
            <div className="flex-1 text-center sm:text-right">
              <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap mb-1">
                <h2 className="text-xl font-bold">{user.firstName} {user.lastName}</h2>
                <Badge variant={user.isActive ? "success" : "danger"}>
                  {user.isActive ? "فعال" : "مسدود"}
                </Badge>
                <Badge variant="info">{roleLabels[user.role]}</Badge>
              </div>
              <p className="text-sm text-[#71717a] font-mono" dir="ltr">{user.phone}</p>
              <p className="text-xs text-[#52525b] mt-1">آخرین ورود: {formatRelativeTime(user.lastLoginAt)}</p>
            </div>
            <Button
              variant={user.isActive ? "danger" : "success"}
              onClick={() => setConfirmAction(user.isActive ? "block" : "activate")}
            >
              {user.isActive ? <><Ban size={16} /> مسدودسازی</> : <><CheckCircle size={16} /> فعال‌سازی</>}
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
            <div className="text-xs text-[#71717a] mb-1">تاریخ ثبت‌نام</div>
            <div className="font-bold">{user.registeredAt}</div>
          </div>
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
            <div className="text-xs text-[#71717a] mb-1">تعداد درخواست‌ها</div>
            <div className="font-bold">{user.totalRequests.toLocaleString("fa-IR")}</div>
          </div>
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
            <div className="text-xs text-[#71717a] mb-1">مجموع پرداخت</div>
            <div className="font-bold text-[#22c55e]">{formatToman(user.totalSpent)}</div>
          </div>
        </div>

        {/* Role management */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <Shield size={18} className="text-[#3b82f6]" />
            <h3 className="font-bold">تغییر نقش کاربری</h3>
          </div>
          <div className="max-w-sm">
            <SearchPicker
              options={roleOptions}
              value={selectedRole}
              onChange={(opt) => setSelectedRole(opt?.id || "")}
              label="نقش جدید"
              placeholder="انتخاب نقش"
            />
          </div>
          <div className="mt-4">
            <Button onClick={saveRole} loading={saving} disabled={selectedRole === user.role}>
              <Save size={16} />
              ذخیره تغییر نقش
            </Button>
          </div>
          <p className="text-xs text-[#71717a] mt-3 leading-relaxed">
            تغییر نقش بلافاصله روی دسترسی‌های کاربر (RBAC) اثر می‌گذارد و در گزارش حسابرسی ثبت می‌شود.
          </p>
        </div>
      </main>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={toggleActive}
        title={confirmAction === "block" ? "مسدودسازی کاربر؟" : "فعال‌سازی کاربر؟"}
        description={
          confirmAction === "block"
            ? "کاربر مسدود نمی‌تواند وارد شود یا از خدمات استفاده کند. این اقدام در گزارش حسابرسی ثبت می‌شود."
            : "کاربر دوباره می‌تواند وارد شود و از تمام خدمات استفاده کند."
        }
        confirmText={confirmAction === "block" ? "مسدود کن" : "فعال کن"}
        variant={confirmAction === "block" ? "danger" : "info"}
      />
    </div>
  );
}
