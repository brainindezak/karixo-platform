"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Search, Lock, Check, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { Drawer } from "@/components/ui/Drawer";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast } from "@/components/ui/Toast";

interface PermissionItem {
  id: string;
  key: string;
  name: string;
  module: string;
  description: string | null;
}

interface Role {
  id: string;
  key: string;
  name: string;
  permissionKeys: string[];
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

const moduleColors: Record<string, string> = {
  users: "bg-[#3b82f6]/10 text-[#3b82f6]",
  specialists: "bg-[#22c55e]/10 text-[#22c55e]",
  finance: "bg-[#f59e0b]/10 text-[#f59e0b]",
  requests: "bg-[#a855f7]/10 text-[#a855f7]",
  support: "bg-[#14b8a6]/10 text-[#14b8a6]",
  system: "bg-[#71717a]/10 text-[#a1a1aa]",
  staff: "bg-[#ef4444]/10 text-[#ef4444]",
};

export default function PermissionsPage() {
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [assignTarget, setAssignTarget] = useState<PermissionItem | null>(null);
  const [checkedRoles, setCheckedRoles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/permissions").then((r) => r.json()),
      fetch("/api/admin/roles").then((r) => r.json()),
    ])
      .then(([permsRes, rolesRes]) => {
        if (permsRes.success) setPermissions(permsRes.data.permissions);
        if (rolesRes.success) setRoles(rolesRes.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const modules = Array.from(new Set(permissions.map((p) => p.module)));

  const filtered = permissions.filter((p) => {
    if (moduleFilter && p.module !== moduleFilter) return false;
    if (search && !p.name.includes(search) && !p.key.includes(search) && !(p.description || "").includes(search)) return false;
    return true;
  });

  const grouped = filtered.reduce<Record<string, PermissionItem[]>>((acc, p) => {
    (acc[p.module] ||= []).push(p);
    return acc;
  }, {});

  const openAssign = (perm: PermissionItem) => {
    setAssignTarget(perm);
    setCheckedRoles(roles.filter((r) => r.permissionKeys.includes(perm.key)).map((r) => r.id));
  };

  const toggleRole = (roleId: string) => {
    setCheckedRoles((prev) => (prev.includes(roleId) ? prev.filter((r) => r !== roleId) : [...prev, roleId]));
  };

  const saveAssign = async () => {
    if (!assignTarget) return;
    setSaving(true);
    try {
      // Sync this permission to each role (add/remove as needed).
      await Promise.all(
        roles.map((role) => {
          const hasPerm = role.permissionKeys.includes(assignTarget.key);
          const shouldHave = checkedRoles.includes(role.id);
          if (hasPerm === shouldHave) return Promise.resolve();

          const nextKeys = shouldHave
            ? [...role.permissionKeys, assignTarget.key]
            : role.permissionKeys.filter((k) => k !== assignTarget.key);

          return fetch(`/api/admin/roles/${role.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ permissionKeys: nextKeys }),
          });
        })
      );

      // Refresh roles to reflect the new assignment.
      const rolesRes = await fetch("/api/admin/roles").then((r) => r.json());
      if (rolesRes.success) setRoles(rolesRes.data);

      showToast("success", "تخصیص مجوز به نقش‌ها به‌روزرسانی شد");
      setAssignTarget(null);
    } catch {
      showToast("error", "خطا در ذخیره تخصیص");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">مدیریت مجوزها</h1>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input placeholder="جستجوی مجوز..." value={search} onChange={(e) => setSearch(e.target.value)} icon={<Search size={16} />} />
          <SearchPicker
            options={modules.map((m) => ({ id: m, label: moduleLabels[m] || m }))}
            value={moduleFilter}
            onChange={(opt) => setModuleFilter(opt?.id || "")}
            placeholder="فیلتر بر اساس ماژول"
          />
        </div>

        {loading ? (
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32 w-full rounded-3xl" />)}</div>
        ) : Object.keys(grouped).length === 0 ? (
          <EmptyState icon="🔐" title="مجوزی یافت نشد" description="فیلترها را تغییر دهید" />
        ) : (
          <div className="space-y-6">
            {Object.entries(grouped).map(([module, perms]) => (
              <section key={module}>
                <div className="flex items-center gap-2 mb-3">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${moduleColors[module] || "bg-[#27272a]"}`}>
                    <Lock size={15} />
                  </div>
                  <h2 className="font-bold">{moduleLabels[module] || module}</h2>
                  <Badge variant="default" size="sm">{perms.length.toLocaleString("fa-IR")} مجوز</Badge>
                </div>

                <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
                  {perms.map((perm, i) => {
                    const assigned = roles.filter((r) => r.permissionKeys.includes(perm.key));
                    return (
                      <div
                        key={perm.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 ${
                          i < perms.length - 1 ? "border-b border-[#27272a]" : ""
                        } hover:bg-[#1c1c1f] transition-colors`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-sm">{perm.name}</div>
                          <code className="text-[10px] text-[#71717a] font-mono">{perm.key}</code>
                          {perm.description && <p className="text-xs text-[#71717a] mt-1">{perm.description}</p>}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <div className="flex flex-wrap gap-1.5">
                            {assigned.length === 0 ? (
                              <Badge variant="warning" size="sm">بدون نقش</Badge>
                            ) : (
                              assigned.slice(0, 3).map((r) => (
                                <Badge key={r.id} variant="info" size="sm">{r.name}</Badge>
                              ))
                            )}
                            {assigned.length > 3 && <Badge variant="info" size="sm">+{(assigned.length - 3).toLocaleString("fa-IR")}</Badge>}
                          </div>
                          <Button variant="outline" size="sm" onClick={() => openAssign(perm)}>
                            تخصیص به نقش
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Assign drawer */}
      <Drawer open={!!assignTarget} onClose={() => setAssignTarget(null)} title={assignTarget ? `تخصیص «${assignTarget.name}» به نقش‌ها` : ""} side="left">
        {assignTarget && (
          <div className="space-y-4">
            <div className="bg-[#09090b] border border-[#27272a] rounded-2xl p-4">
              <div className="font-bold text-sm">{assignTarget.name}</div>
              <code className="text-[10px] text-[#71717a] font-mono">{assignTarget.key}</code>
            </div>

            <div className="space-y-1.5">
              {roles.map((role) => {
                const checked = checkedRoles.includes(role.id);
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => toggleRole(role.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border text-right transition-all ${
                      checked ? "border-[#3b82f6]/40 bg-[#3b82f6]/10" : "border-[#27272a] hover:border-[#3f3f46]"
                    }`}
                  >
                    <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${checked ? "border-[#3b82f6] bg-[#3b82f6]" : "border-[#3f3f46]"}`}>
                      {checked && <Check size={12} className="text-white" />}
                    </span>
                    <span className="text-sm font-medium">{role.name}</span>
                  </button>
                );
              })}
            </div>

            <Button className="w-full" onClick={saveAssign} loading={saving}>
              <Save size={16} />
              ذخیره تخصیص
            </Button>
          </div>
        )}
      </Drawer>
    </div>
  );
}
