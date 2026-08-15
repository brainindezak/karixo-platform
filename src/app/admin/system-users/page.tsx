"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Ban, CheckCircle, History, KeyRound, LogOut as LogOutIcon, PauseCircle, Pencil, PlayCircle, ScrollText, Search, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Drawer } from "@/components/ui/Drawer";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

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
    playClickTick();
    try {
      const res = await fetch("/api/admin/system-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", data.message || "کارمند داخلی با موفقیت اضافه شد");
        setCreateOpen(false);
        setForm({ firstName: "", lastName: "", phone: "", email: "", roleId: "" });
        load();
      } else {
        showToast("error", data.message || "خطا در ایجاد کاربر");
      }
    } finally {
      setCreating(false);
    }
  };

  const runAction = async () => {
    if (!actionConfirm) return;
    setActionLoading(true);
    playClickTick();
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
        playSuccessChime();
        showToast("success", data.message || "عملیات انجام شد");
        load();
      } else {
        showToast("error", data.message || "خطا در اجرای عملیات");
      }
    } finally {
      setActionLoading(false);
      setActionConfirm(null);
    }
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    playClickTick();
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
      playSuccessChime();
      showToast("success", data.message || "تغییرات ذخیره شد");
      setEditTarget(null);
      load();
    } else {
      showToast("error", data.message || "خطا");
    }
  };

  const actionMeta = {
    reset: { title: "ریست رمز عبور؟", description: "رمز جدید موقت صادر و کاربر در ورود بعدی مجبور به تغییر رمز می‌شود.", variant: "warning" as const, confirmText: "ریست رمز" },
    logout: { title: "خروج اجباری از همه دستگاه‌ها؟", description: "تمام نشست‌های فعال این کاربر بلافاصله خاتمه می‌یابد.", variant: "danger" as const, confirmText: "خروج اجباری" },
    toggle: { title: "تغییر وضعیت فعالیت؟", description: "کاربر غیرفعال نمی‌تواند وارد پنل شود.", variant: "danger" as const, confirmText: "تایید" },
    suspend: { title: "تعلیق موقت کارمند؟", description: "دسترسی کارمند بلافاصله قطع و تمام نشست‌های فعال او خاتمه می‌یابد.", variant: "danger" as const, confirmText: "تعلیق کن" },
    unsuspend: { title: "رفع تعلیق کارمند؟", description: "دسترسی کارمند به پنل بازگردانده می‌شود.", variant: "info" as const, confirmText: "رفع تعلیق" },
    delete: { title: "حذف کارمند؟", description: "کارمند از فهرست حذف می‌شود اما سوابق حسابرسی او حفظ خواهد شد.", variant: "danger" as const, confirmText: "حذف کن" },
  };

  const openHistory = async (user: StaffUser) => {
    setHistoryUser(user);
    setHistoryLoading(true);
    playClickTick();
    try {
      const res = await fetch(`/api/admin/system-users/${user.id}/activity`);
      const data = await res.json();
      if (data.success) setHistoryLogs(data.data.logs);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>پنل مدیریت</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <h1 className="font-bold text-sm text-white">کاربران داخلی و کادر مدیریت سیستم</h1>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)} className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">
            <UserPlus size={14} className="ml-1" />
            کاربر جدید
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4">
          <Input placeholder="جستجوی نام یا شماره کارمند..." value={search} onChange={(e) => setSearch(e.target.value)} icon={<Search size={15} />} className="bg-zinc-950" />
          <SearchPicker
            options={roles.map((r) => ({ id: r.id, label: r.name }))}
            value={roleFilter}
            onChange={(opt) => setRoleFilter(opt?.id || "")}
            placeholder="فیلتر بر اساس نقش سازمانی..."
          />
        </div>

        {loading ? (
          <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-3xl bg-zinc-900/60" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState icon={<Users size={40} className="text-zinc-600" />}
              title="کاربری با این مشخصات یافت نشد"
              description="کارمند جدیدی اضافه کنید"
              action={<Button onClick={() => setCreateOpen(true)} className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl mt-3">افزودن کاربر</Button>}
            />
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((user) => (
              <div key={user.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift">
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-base shrink-0">
                      {user.firstName[0]}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="font-bold text-sm text-white">{user.firstName} {user.lastName}</span>
                        <Badge variant="info" size="sm">{user.roleName}</Badge>
                        <Badge variant={user.isActive ? "success" : "danger"} size="sm">
                          {user.isActive ? "فعال" : "غیرفعال"}
                        </Badge>
                        {user.status === "suspended" && <Badge variant="danger" size="sm">تعلیق‌شده</Badge>}
                        {user.mustResetPassword && <Badge variant="warning" size="sm">تغییر رمز اجباری</Badge>}
                      </div>
                      <div className="text-xs text-zinc-400" dir="ltr">
                        {user.phone}{user.email ? ` • ${user.email}` : ""}
                      </div>
                      <div className="text-[10px] text-zinc-500 mt-1">
                        آخرین ورود: {user.lastLoginAt ? formatRelativeTime(user.lastLoginAt) : "تاکنون وارد نشده"}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => { setEditTarget(user); setEditRoleId(user.roleId); }}>
                      <Pencil size={13} className="ml-1" />
                      ویرایش
                    </Button>
                    <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => setActionConfirm({ type: "reset", user })}>
                      <KeyRound size={13} className="ml-1" />
                      ریست رمز
                    </Button>
                    <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => setActionConfirm({ type: "logout", user })}>
                      <LogOutIcon size={13} className="ml-1" />
                      خروج اجباری
                    </Button>
                    <Button
                      variant={user.isActive ? "danger" : "success"}
                      size="sm"
                      className="text-xs font-bold"
                      onClick={() => setActionConfirm({ type: "toggle", user })}
                    >
                      {user.isActive ? <Ban size={13} className="ml-1" /> : <CheckCircle size={13} className="ml-1" />}
                      {user.isActive ? "غیرفعال" : "فعال"}
                    </Button>
                    {user.status === "suspended" ? (
                      <Button variant="success" size="sm" className="text-xs font-bold" onClick={() => setActionConfirm({ type: "unsuspend", user })}>
                        <PlayCircle size={13} className="ml-1" />
                        رفع تعلیق
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" className="text-xs border-zinc-800 text-amber-400" onClick={() => setActionConfirm({ type: "suspend", user })}>
                        <PauseCircle size={13} className="ml-1" />
                        تعلیق
                      </Button>
                    )}
                    <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => openHistory(user)}>
                      <History size={13} className="ml-1" />
                      تاریخچه
                    </Button>
                    <Button variant="danger" size="sm" className="text-xs" onClick={() => setActionConfirm({ type: "delete", user })}>
                      <Trash2 size={13} className="ml-1" />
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
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="افزودن کاربر و کارمند جدید">
        <div className="space-y-4 py-2 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <Input label="نام" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required className="bg-zinc-950" />
            <Input label="نام خانوادگی" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required className="bg-zinc-950" />
          </div>
          <Input label="شماره موبایل" dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="09123456789" required className="bg-zinc-950" />
          <Input label="ایمیل (اختیاری)" dir="ltr" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="bg-zinc-950" />
          <SearchPicker
            label="نقش سازمانی"
            options={roles.map((r) => ({ id: r.id, label: r.name, sublabel: r.isSystem ? "نقش سیستمی" : "نقش سفارشی" }))}
            value={form.roleId}
            onChange={(opt) => setForm({ ...form, roleId: opt?.id || "" })}
            placeholder="انتخاب نقش"
            required
          />
          <div className="flex gap-2 pt-2">
            <Button className="flex-1 bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl" onClick={create} loading={creating}>
              <ShieldCheck size={16} className="ml-1" />
              ایجاد کارمند
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs rounded-xl" onClick={() => setCreateOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>

      {/* Edit drawer */}
      <Drawer open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="ویرایش کاربر داخلی" side="left">
        {editTarget && (
          <div className="space-y-4 text-xs">
            <Input label="نام" value={editTarget.firstName} onChange={(e) => setEditTarget({ ...editTarget, firstName: e.target.value })} className="bg-zinc-950" />
            <Input label="نام خانوادگی" value={editTarget.lastName} onChange={(e) => setEditTarget({ ...editTarget, lastName: e.target.value })} className="bg-zinc-950" />
            <Input label="ایمیل" dir="ltr" value={editTarget.email || ""} onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })} className="bg-zinc-950" />
            <SearchPicker
              label="تغییر نقش"
              options={roles.map((r) => ({ id: r.id, label: r.name }))}
              value={editRoleId}
              onChange={(opt) => setEditRoleId(opt?.id || "")}
              placeholder="انتخاب نقش جدید"
            />
            <Button className="w-full bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl py-3" onClick={saveEdit}>ذخیره تغییرات</Button>
          </div>
        )}
      </Drawer>

      {/* Activity history */}
      <Drawer
        open={Boolean(historyUser)}
        onClose={() => setHistoryUser(null)}
        title={historyUser ? `تاریخچه فعالیت «${historyUser.firstName} ${historyUser.lastName}»` : ""}
        side="left"
        size="lg"
      >
        {historyLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-2xl bg-zinc-900/60" />
            ))}
          </div>
        ) : historyLogs.length === 0 ? (
          <EmptyState icon={<ScrollText size={40} className="text-zinc-600" />} title="فعالیتی ثبت نشده است" />
        ) : (
          <div className="space-y-2 text-xs">
            {historyLogs.map((log) => (
              <div key={log.id} className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-3">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="font-bold text-white text-xs">{log.action}</span>
                  <Badge variant={log.result === "success" ? "success" : "danger"} size="sm">
                    {log.result === "success" ? "موفق" : "ناموفق"}
                  </Badge>
                </div>
                <div className="text-[10px] text-zinc-400 flex flex-wrap gap-2">
                  <span>{log.ipAddress || "IP نامشخص"}</span>
                  <span>{formatRelativeTime(log.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(actionConfirm)}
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
