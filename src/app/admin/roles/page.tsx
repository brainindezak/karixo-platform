"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {ArrowRight, Check, Copy, Pencil, Plus, Shield, ShieldCheck, Trash2, User, Users} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Drawer } from "@/components/ui/Drawer";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast } from "@/components/ui/Toast";

interface Role {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  permissionKeys: string[];
}

interface PermissionItem {
  id: string;
  key: string;
  name: string;
  module: string;
  description: string;
}

const moduleLabels: Record<string, string> = {
  users: "کاربران",
  specialists: "متخصصین",
  finance: "مالی",
  requests: "درخواست‌ها",
  support: "پشتیبانی",
  system: "سیستم",
  staff: "کاربران داخلی",
};

export default function RolesPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "copy">("create");
  const [sourceRole, setSourceRole] = useState<Role | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<Role | null>(null);
  const [editKeys, setEditKeys] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);
  const [membersRole, setMembersRole] = useState<Role | null>(null);
  const [members, setMembers] = useState<Array<{ id: string; firstName: string; lastName: string; phone: string; status: string }>>([]);
  const [membersLoading, setMembersLoading] = useState(false);

  const openMembers = async (role: Role) => {
    setMembersRole(role);
    setMembersLoading(true);
    try {
      const res = await fetch(`/api/admin/roles/${role.id}/users`);
      const data = await res.json();
      if (data.success) setMembers(data.data.members);
    } finally {
      setMembersLoading(false);
    }
  };

  const fetchRolesData = async () => {
    const [rolesRes, permsRes] = await Promise.all([
      fetch("/api/admin/roles").then((r) => r.json()),
      fetch("/api/admin/permissions").then((r) => r.json()),
    ]);
    return { rolesRes, permsRes };
  };

  // Refresh entry point for user actions (create / update / delete).
  const load = async () => {
    setLoading(true);
    try {
      const { rolesRes, permsRes } = await fetchRolesData();
      if (rolesRes.success) setRoles(rolesRes.data);
      if (permsRes.success) setPermissions(permsRes.data.permissions);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchRolesData()
      .then(({ rolesRes, permsRes }) => {
        if (!active) return;
        if (rolesRes.success) setRoles(rolesRes.data);
        if (permsRes.success) setPermissions(permsRes.data.permissions);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleEditKey = (key: string) => {
    setEditKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const submitCreate = async () => {
    if (!name.trim()) {
      showToast("error", "نام نقش الزامی است");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          sourceRoleId: modalMode === "copy" ? sourceRole?.id : null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
        setModalOpen(false);
        setName("");
        setDescription("");
        setSourceRole(null);
        load();
      } else {
        showToast("error", data.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/roles/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissionKeys: editKeys }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
        setEditTarget(null);
        load();
      } else {
        showToast("error", data.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/roles/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
        setDeleteTarget(null);
        load();
      } else {
        showToast("error", data.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const groupedPermissions = permissions.reduce<Record<string, PermissionItem[]>>((acc, p) => {
    (acc[p.module] ||= []).push(p);
    return acc;
  }, {});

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
            <h1 className="font-bold">مدیریت نقش‌ها</h1>
          </div>
          <Button size="sm" onClick={() => { setModalMode("create"); setModalOpen(true); }}>
            <Plus size={14} />
            نقش جدید
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-3xl" />)}</div>
        ) : roles.length === 0 ? (
          <EmptyState icon={<Shield size={40} />} title="نقشی ثبت نشده است" action={<Button onClick={() => { setModalMode("create"); setModalOpen(true); }}>ایجاد نقش</Button>} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {roles.map((role) => (
              <div key={role.id} className="bg-surface border border-border rounded-3xl p-6 hover:border-border-light transition-all">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div className="flex items-start gap-3">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${role.isSystem ? "bg-accent/10 text-accent" : "bg-[#a855f7]/10 text-[#a855f7]"}`}>
                      <ShieldCheck size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold">{role.name}</h3>
                        <Badge variant={role.isSystem ? "info" : "default"} size="sm">
                          {role.isSystem ? "سیستمی" : "سفارشی"}
                        </Badge>
                        {!role.isActive && <Badge variant="danger" size="sm">غیرفعال</Badge>}
                      </div>
                      {role.description && <p className="text-xs text-text-muted mt-1">{role.description}</p>}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-text-secondary mb-4">
                  {role.permissionKeys.length.toLocaleString("fa-IR")} مجوز اختصاص‌یافته
                </div>

                <div className="flex flex-wrap gap-1.5 mb-5">
                  {role.permissionKeys.slice(0, 6).map((k) => (
                    <Badge key={k} variant="default" size="sm">{k}</Badge>
                  ))}
                  {role.permissionKeys.length > 6 && (
                    <Badge variant="default" size="sm">+{(role.permissionKeys.length - 6).toLocaleString("fa-IR")}</Badge>
                  )}
                </div>

                <div className="flex gap-2 pt-4 border-t border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { setEditTarget(role); setEditKeys(role.permissionKeys); }}
                  >
                    <Pencil size={13} />
                    ویرایش مجوزها
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { setModalMode("copy"); setSourceRole(role); setName(`${role.name} (کپی)`); setModalOpen(true); }}
                  >
                    <Copy size={13} />
                    کپی
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openMembers(role)}>
                    <Users size={13} />
                    کاربران نقش
                  </Button>
                  {!role.isSystem && (
                    <Button variant="danger" size="sm" onClick={() => setDeleteTarget(role)}>
                      <Trash2 size={13} />
                      حذف
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create / Copy modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={modalMode === "copy" ? `کپی از «${sourceRole?.name}»` : "ایجاد نقش جدید"}>
        <div className="space-y-4">
          <Input label="نام نقش" value={name} onChange={(e) => setName(e.target.value)} required />
          <Textarea label="توضیحات" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          {modalMode === "copy" && (
            <p className="text-xs text-text-secondary bg-accent/10 border border-accent/20 rounded-xl p-3">
              تمام مجوزهای نقش «{sourceRole?.name}» به نقش جدید منتقل می‌شود و پس از ایجاد قابل ویرایش است.
            </p>
          )}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={submitCreate} loading={saving}>ایجاد</Button>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>

      {/* Edit permissions drawer */}
      <Drawer open={!!editTarget} onClose={() => setEditTarget(null)} title={editTarget ? `مجوزهای «${editTarget.name}»` : ""} side="left" size="lg">
        {editTarget && (
          <div className="space-y-5">
            <p className="text-xs text-text-muted">
              {editKeys.length.toLocaleString("fa-IR")} مجوز انتخاب شده
            </p>
            {Object.entries(groupedPermissions).map(([module, perms]) => (
              <div key={module}>
                <h4 className="font-bold text-sm text-text-secondary mb-2">{moduleLabels[module] || module}</h4>
                <div className="space-y-1.5">
                  {perms.map((p) => {
                    const checked = editKeys.includes(p.key);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => toggleEditKey(p.key)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border text-right transition-all ${
                          checked ? "border-accent/40 bg-accent/10" : "border-border hover:border-border-light"
                        }`}
                      >
                        <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${checked ? "border-accent bg-accent" : "border-border-light"}`}>
                          {checked && <Check size={12} className="text-white" />}
                        </span>
                        <span className="flex-1">
                          <span className="block text-sm font-medium">{p.name}</span>
                          <span className="block text-[10px] text-text-muted font-mono mt-0.5">{p.key}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <Button className="w-full" onClick={saveEdit} loading={saving}>ذخیره مجوزها</Button>
          </div>
        )}
      </Drawer>

      {/* Members of a role */}
      <Drawer
        open={!!membersRole}
        onClose={() => setMembersRole(null)}
        title={membersRole ? `کاربران نقش «${membersRole.name}»` : ""}
        side="left"
      >
        {membersLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-2xl" />)}
          </div>
        ) : members.length === 0 ? (
          <EmptyState icon={<User size={40} />} title="کاربری با این نقش نیست" description="می‌توانید از بخش کاربران داخلی، این نقش را تخصیص دهید" />
        ) : (
          <div className="space-y-2">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 bg-bg border border-border rounded-2xl p-3">
                <div className="w-9 h-9 rounded-full bg-accent/15 text-accent flex items-center justify-center text-sm font-bold shrink-0">
                  {m.firstName[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{m.firstName} {m.lastName}</div>
                  <div className="text-[10px] text-text-muted font-mono" dir="ltr">{m.phone}</div>
                </div>
                <Badge variant={m.status === "active" ? "success" : m.status === "suspended" ? "danger" : "default"} size="sm">
                  {m.status === "active" ? "فعال" : m.status === "suspended" ? "تعلیق" : "غیرفعال"}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={`حذف نقش «${deleteTarget?.name}»؟`}
        description="این عملیات قابل بازگشت نیست. کاربرانی که این نقش را دارند، مجوزهای خود را از دست می‌دهند."
        confirmText="حذف نقش"
        variant="danger"
        loading={saving}
      />
    </div>
  );
}
