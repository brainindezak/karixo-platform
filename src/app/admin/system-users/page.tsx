"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {ArrowRight, Ban, CheckCircle, History, KeyRound, LogOut as LogOutIcon, PauseCircle, Pencil, PlayCircle, ScrollText, Search, ShieldCheck, Trash2, UserPlus, Users} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Drawer } from "@/components/ui/Drawer";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/core/utils/jalali";

interface StaffRole {
  id: string;
  key: string;
  name: string;
  isSystem: boolean;
}

interface StaffUser {
  id: string;
  phone: string;
  email: string | null;
  firstName: string;
  lastName: string;
  roleId: string;
  roleName: string;
  isActive: boolean;
  mustResetPassword: boolean;
  status: string;
  suspendedReason: string | null;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  createdAt: string;
}

export default function SystemUsersPage() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", email: "", roleId: "" });

  const [editTarget, setEditTarget] = useState<StaffUser | null>(null);
  const [editRoleId, setEditRoleId] = useState("");
  const [actionConfirm, setActionConfirm] = useState<{ type: "reset" | "logout" | "toggle" | "suspend" | "unsuspend" | "delete"; user: StaffUser } | null>(null);
  const [historyUser, setHistoryUser] = useState<StaffUser | null>(null);
  const [historyLogs, setHistoryLogs] = useState<Array<{ id: string; action: string; module: string; result: string; ipAddress: string | null; browser: string | null; os: string | null; createdAt: string }>>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchUsersData = async () => {
    const [usersRes, rolesRes] = await Promise.all([
      fetch("/api/admin/system-users").then((r) => r.json()),
      fetch("/api/admin/roles").then((r) => r.json()),
    ]);
    return { usersRes, rolesRes };
  };

  // Refresh entry point for user actions (create / toggle / delete).
  const load = async () => {
    setLoading(true);
    try {
      const { usersRes, rolesRes } = await fetchUsersData();
      if (usersRes.success) setUsers(usersRes.data);
      if (rolesRes.success) setRoles(rolesRes.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchUsersData()
      .then(({ usersRes, rolesRes }) => {
        if (!active) return;
        if (usersRes.success) setUsers(usersRes.data);
        if (rolesRes.success) setRoles(rolesRes.data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = users.filter((u) => {
    if (search && !`${u.firstName} ${u.lastName}`.includes(search) && !u.phone.includes(search)) return false;
    if (roleFilter && u.roleId !== roleFilter) return false;
    return true;
  });

  const create = async () => {
    if (!form.firstName || !form.lastName || !form.phone || !form.roleId) {
      showToast("error", "نام، نام خانوادگی، شماره موبایل و نقش الزامی هستند");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/admin/system-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
        setCreateOpen(false);
        setForm({ firstName: "", lastName: "", phone: "", email: "", roleId: "" });
        load();
      } else {
        showToast("error", data.message);
      }
    } finally {
      setCreating(false);
    }
  };

  const runAction = async () => {
    if (!actionConfirm) return;
    setActionLoading(true);
    const { type, user } = actionConfirm;
    const body =
      type === "reset"
        ? { resetPassword: true }
        : type === "logout"
        ? { forceLogout: true }
        : type === "suspend"
        ? { suspend: true, reason: "تعلیق توسط مدیر" }
        : type === "unsuspend"
        ? { suspend: false }
        : { isActive: !user.isActive };

    try {
      const res = await fetch(`/api/admin/system-users/${user.id}`, {
        method: type === "delete" ? "DELETE" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: type === "delete" ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
        load();
      } else {
        showToast("error", data.message);
      }
    } finally {
      setActionLoading(false);
      setActionConfirm(null);
    }
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    const res = await fetch(`/api/admin/system-users/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: editTarget.firstName,
        lastName: editTarget.lastName,
        email: editTarget.email,
        roleId: editRoleId || editTarget.roleId,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast("success", data.message);
      setEditTarget(null);
      load();
    } else {
      showToast("error", data.message);
    }
  };

  const actionMeta = {
    reset: { title: "ریست رمز عبور؟", description: "رمز جدید موقت صادر و کاربر در ورود بعدی مجبور به تغییر رمز می‌شود. همچنین از همه دستگاه‌ها خارج می‌شود.", variant: "warning" as const, confirmText: "ریست رمز" },
    logout: { title: "خروج اجباری از همه دستگاه‌ها؟", description: "تمام نشست‌های فعال این کاربر بلافاصله خاتمه می‌یابد.", variant: "danger" as const, confirmText: "خروج اجباری" },
    toggle: { title: "تغییر وضعیت فعالیت؟", description: "کاربر غیرفعال نمی‌تواند وارد پنل شود.", variant: "danger" as const, confirmText: "تایید" },
    suspend: { title: "تعلیق موقت کارمند؟", description: "دسترسی کارمند بلافاصله قطع و تمام نشست‌های فعال او خاتمه می‌یابد. این اقدام در گزارش حسابرسی ثبت می‌شود.", variant: "danger" as const, confirmText: "تعلیق کن" },
    unsuspend: { title: "رفع تعلیق کارمند؟", description: "دسترسی کارمند به پنل بازگردانده می‌شود.", variant: "info" as const, confirmText: "رفع تعلیق" },
    delete: { title: "حذف کارمند؟", description: "کارمند از فهرست حذف می‌شود اما سوابق حسابرسی او برای پیگیری‌های آتی حفظ خواهد شد.", variant: "danger" as const, confirmText: "حذف کن" },
  };

  const openHistory = async (user: StaffUser) => {
    setHistoryUser(user);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/admin/system-users/${user.id}/activity`);
      const data = await res.json();
      if (data.success) setHistoryLogs(data.data.logs);
    } finally {
      setHistoryLoading(false);
    }
  };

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
            <h1 className="font-bold">کاربران داخلی سیستم</h1>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus size={14} />
            کاربر جدید
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input placeholder="جستجو (نام یا شماره)..." value={search} onChange={(e) => setSearch(e.target.value)} icon={<Search size={16} />} />
          <SearchPicker
            options={roles.map((r) => ({ id: r.id, label: r.name }))}
            value={roleFilter}
            onChange={(opt) => setRoleFilter(opt?.id || "")}
            placeholder="فیلتر بر اساس نقش"
          />
        </div>

        {loading ? (
          <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-3xl" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Users size={40} />}
            title="کاربری یافت نشد"
            description="کاربر داخلی جدیدی اضافه کنید"
            action={<Button onClick={() => setCreateOpen(true)}>افزودن کاربر</Button>}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((user) => (
              <div key={user.id} className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all">
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold shrink-0">
                      {user.firstName[0]}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm">{user.firstName} {user.lastName}</span>
                        <Badge variant="info" size="sm">{user.roleName}</Badge>
                        <Badge variant={user.isActive ? "success" : "danger"} size="sm">
                          {user.isActive ? "فعال" : "غیرفعال"}
                        </Badge>
                        {user.status === "suspended" && <Badge variant="danger" size="sm">تعلیق‌شده</Badge>}
                        {user.mustResetPassword && <Badge variant="warning" size="sm">در انتظار تغییر رمز</Badge>}
                      </div>
                      <div className="text-xs text-text-muted mt-1 font-mono" dir="ltr">
                        {user.phone}{user.email ? ` • ${user.email}` : ""}
                      </div>
                      <div className="text-[10px] text-text-faint mt-0.5">
                        آخرین ورود: {user.lastLoginAt ? formatRelativeTime(user.lastLoginAt) : "هرگز"}
                        {user.lastLoginIp ? ` • IP: ${user.lastLoginIp}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <Button variant="outline" size="sm" onClick={() => { setEditTarget(user); setEditRoleId(user.roleId); }}>
                      <Pencil size={13} />
                      ویرایش
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setActionConfirm({ type: "reset", user })}>
                      <KeyRound size={13} />
                      ریست رمز
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setActionConfirm({ type: "logout", user })}>
                      <LogOutIcon size={13} />
                      خروج اجباری
                    </Button>
                    <Button
                      variant={user.isActive ? "danger" : "success"}
                      size="sm"
                      onClick={() => setActionConfirm({ type: "toggle", user })}
                    >
                      {user.isActive ? <Ban size={13} /> : <CheckCircle size={13} />}
                      {user.isActive ? "غیرفعال" : "فعال"}
                    </Button>
                    {user.status === "suspended" ? (
                      <Button variant="success" size="sm" onClick={() => setActionConfirm({ type: "unsuspend", user })}>
                        <PlayCircle size={13} />
                        رفع تعلیق
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setActionConfirm({ type: "suspend", user })}>
                        <PauseCircle size={13} />
                        تعلیق
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => openHistory(user)}>
                      <History size={13} />
                      تاریخچه
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => setActionConfirm({ type: "delete", user })}>
                      <Trash2 size={13} />
                      حذف
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="افزودن کاربر داخلی">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="نام" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required />
            <Input label="نام خانوادگی" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required />
          </div>
          <Input label="شماره موبایل" dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="09123456789" required />
          <Input label="ایمیل (اختیاری)" dir="ltr" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <SearchPicker
            label="نقش"
            options={roles.map((r) => ({ id: r.id, label: r.name, sublabel: r.isSystem ? "نقش سیستمی" : "نقش سفارشی" }))}
            value={form.roleId}
            onChange={(opt) => setForm({ ...form, roleId: opt?.id || "" })}
            placeholder="انتخاب نقش"
            required
          />
          <div className="flex gap-2 pt-2">
            <Button className="flex-1" onClick={create} loading={creating}>
              <ShieldCheck size={16} />
              ایجاد کاربر
            </Button>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>انصراف</Button>
          </div>
          <p className="text-xs text-text-muted">رمز موقت به شماره کاربر ارسال و تغییر در اولین ورود اجباری می‌شود.</p>
        </div>
      </Modal>

      {/* Edit drawer */}
      <Drawer open={!!editTarget} onClose={() => setEditTarget(null)} title="ویرایش کاربر داخلی" side="left">
        {editTarget && (
          <div className="space-y-4">
            <Input label="نام" value={editTarget.firstName} onChange={(e) => setEditTarget({ ...editTarget, firstName: e.target.value })} />
            <Input label="نام خانوادگی" value={editTarget.lastName} onChange={(e) => setEditTarget({ ...editTarget, lastName: e.target.value })} />
            <Input label="ایمیل" dir="ltr" value={editTarget.email || ""} onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })} />
            <SearchPicker
              label="تغییر نقش"
              options={roles.map((r) => ({ id: r.id, label: r.name }))}
              value={editRoleId}
              onChange={(opt) => setEditRoleId(opt?.id || "")}
              placeholder="انتخاب نقش جدید"
            />
            <Button className="w-full" onClick={saveEdit}>ذخیره تغییرات</Button>
          </div>
        )}
      </Drawer>

      {/* Activity history */}
      <Drawer
        open={!!historyUser}
        onClose={() => setHistoryUser(null)}
        title={historyUser ? `تاریخچه فعالیت «${historyUser.firstName} ${historyUser.lastName}»` : ""}
        side="left"
        size="lg"
      >
        {historyLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-2xl" />
            ))}
          </div>
        ) : historyLogs.length === 0 ? (
          <EmptyState icon={<ScrollText size={40} />} title="فعالیتی ثبت نشده است" description="هنوز عملیاتی توسط این کارمند انجام نشده" />
        ) : (
          <div className="space-y-2">
            {historyLogs.map((log) => (
              <div key={log.id} className="bg-bg border border-border rounded-2xl p-3">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="text-sm font-medium">{log.action}</span>
                  <Badge variant={log.result === "success" ? "success" : "danger"} size="sm">
                    {log.result === "success" ? "موفق" : "ناموفق"}
                  </Badge>
                </div>
                <div className="text-[10px] text-text-faint font-mono flex flex-wrap gap-2">
                  <span>{log.ipAddress || "IP نامشخص"}</span>
                  <span>{log.browser || "-"}</span>
                  <span>{log.os || "-"}</span>
                  <span>{formatRelativeTime(log.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!actionConfirm}
        onClose={() => setActionConfirm(null)}
        onConfirm={runAction}
        title={actionConfirm ? actionMeta[actionConfirm.type].title : ""}
        description={actionConfirm ? actionMeta[actionConfirm.type].description : ""}
        confirmText={actionConfirm ? actionMeta[actionConfirm.type].confirmText : "تایید"}
        variant={actionConfirm ? actionMeta[actionConfirm.type].variant : "warning"}
        loading={actionLoading}
      />
    </div>
  );
}
