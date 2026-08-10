"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, User, Phone, Mail, MapPin, Save, LogOut, Camera, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { broadcastAuthChange, useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";

// ─── KARIXO SHARED PROFILE ─────────────────────────────────────────────────
// M14 hardening: every field is persisted through PATCH /api/users/profile
// (users + client_profiles in PostgreSQL). Avatar flows reuse the global
// upload pipeline (validate → compress → WebP → storage → URL). Logout uses
// the same revocation flow as every other page: POST /api/auth/logout,
// then redirect to the public landing page.

interface ProfileForm {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  provinceId: string;
  citySlug: string;
  address: string;
  nationalCode: string;
}

function syncLocalUser(patch: Partial<Record<string, unknown>>) {
  try {
    const stored = window.localStorage.getItem("karixo_user");
    if (stored) {
      const parsed = JSON.parse(stored);
      window.localStorage.setItem("karixo_user", JSON.stringify({ ...parsed, ...patch }));
      broadcastAuthChange();
    }
  } catch {
    /* non-fatal */
  }
}

export default function ProfilePage() {
  const router = useRouter();
  const session = useCurrentUser();
  const { user } = session;
  // User edits live in `draft`; until the user edits, the form is DERIVED
  // from the shared session store (no effect-based state sync needed).
  const [draft, setDraft] = useState<ProfileForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(user?.avatarUrl ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form: ProfileForm = draft ?? {
    firstName: user?.firstName ?? "",
    lastName: user?.lastName ?? "",
    phone: user?.phone ?? "",
    email: user?.email ?? "",
    provinceId: "",
    citySlug: "",
    address: "",
    nationalCode: "",
  };
  const setForm = setDraft;
  const role = user?.role ?? "client";

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    try {
      // Shared pipeline: validate → compress → WebP → upload → URL in DB.
      const processed = await processImage(file, { maxDimension: 512, quality: 0.82 });
      const url = await uploadImage(processed.blob, "avatars", authHeaders);
      if (!url) {
        showToast("error", "خطا در بارگذاری تصویر");
        return;
      }
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ avatarUrl: url }),
      });
      const data = await res.json();
      if (res.ok) {
        setAvatar(url);
        syncLocalUser({ avatarUrl: url });
        showToast("success", "تصویر پروفایل ذخیره شد");
      } else {
        showToast("error", data.message || "خطا در ذخیره تصویر");
      }
    } catch {
      showToast("error", "فایل تصویر معتبر نیست");
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAvatarRemove = async () => {
    try {
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ avatarUrl: null }),
      });
      if (res.ok) {
        setAvatar(null);
        syncLocalUser({ avatarUrl: null });
        showToast("success", "تصویر پروفایل حذف شد");
      } else {
        showToast("error", "خطا در حذف تصویر");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          address: form.address,
          nationalCode: form.nationalCode,
          provinceId: form.provinceId || undefined,
          cityId: form.citySlug || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        // Keep the shared session identity in sync with the DB.
        syncLocalUser({
          firstName: data.data.firstName,
          lastName: data.data.lastName,
          email: data.data.email,
        });
        setDraft(null);
        showToast("success", "پروفایل با موفقیت به‌روز شد");
      } else {
        showToast("error", data.message || "خطا در ذخیره پروفایل");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  };

  const logout = () => {
    // Same flow as every other page: revoke the server session, clear the
    // local identity, land on the public homepage.
    session.logout();
    router.push("/");
  };

  const roleLabels: Record<string, string> = {
    client: "مشتری",
    specialist: "متخصص",
    admin: "مدیر",
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پروفایل</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Profile Header */}
        <div className="bg-surface border border-border rounded-3xl p-6 flex items-center gap-4">
          <div className="relative shrink-0">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="تصویر پروفایل" className="w-20 h-20 rounded-full object-cover border border-border" />
            ) : (
              <div className="w-20 h-20 rounded-full bg-gradient-to-br from-accent to-[#1d4ed8] flex items-center justify-center text-white text-2xl font-bold">
                {form.firstName?.[0] || "ک"}
              </div>
            )}
            <div className="absolute -bottom-1 -left-1 flex gap-1">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                aria-label="تغییر تصویر پروفایل"
                className="w-7 h-7 rounded-full bg-accent flex items-center justify-center text-white shadow-lg hover:bg-accent-hover transition-colors disabled:opacity-50"
              >
                <Camera size={12} aria-hidden="true" />
              </button>
              {avatar && (
                <button
                  onClick={handleAvatarRemove}
                  aria-label="حذف تصویر پروفایل"
                  className="w-7 h-7 rounded-full bg-danger flex items-center justify-center text-white shadow-lg hover:bg-[#dc2626] transition-colors"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-xl font-bold">{form.firstName} {form.lastName}</h2>
              <Badge variant={role === "admin" ? "danger" : role === "specialist" ? "info" : "default"}>
                {roleLabels[role]}
              </Badge>
            </div>
            <p className="text-sm text-text-muted" dir="ltr">{form.phone}</p>
          </div>
        </div>

        {/* Form */}
        <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
          <h3 className="font-bold text-sm text-text-secondary mb-2">اطلاعات شخصی</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="نام"
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              icon={<User size={16} />}
            />
            <Input
              label="نام خانوادگی"
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              icon={<User size={16} />}
            />
            <Input
              label="شماره موبایل"
              value={form.phone}
              disabled
              dir="ltr"
              icon={<Phone size={16} />}
              hint="برای تغییر شماره با پشتیبانی تماس بگیرید"
            />
            <Input
              label="ایمیل"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              type="email"
              dir="ltr"
              icon={<Mail size={16} />}
            />
            <Input
              label="کد ملی"
              value={form.nationalCode}
              onChange={(e) => setForm({ ...form, nationalCode: e.target.value })}
              maxLength={10}
              dir="ltr"
            />
            <LocationPicker
              provinceSlug={form.provinceId}
              citySlug={form.citySlug}
              onChange={({ provinceSlug, citySlug }) =>
                setForm({ ...form, provinceId: provinceSlug, citySlug })
              }
              className="sm:col-span-2"
            />
          </div>
          <Input
            label="آدرس"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            icon={<MapPin size={16} />}
          />

          <div className="flex justify-end pt-2">
            <Button onClick={save} loading={saving}>
              <Save size={16} />
              ذخیره تغییرات
            </Button>
          </div>
        </div>

        {/* Logout */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm mb-1">خروج از حساب کاربری</h3>
              <p className="text-xs text-text-muted">با خروج، جلسه شما بسته و به صفحه اصلی منتقل می‌شوید</p>
            </div>
            <Button variant="danger" onClick={logout}>
              <LogOut size={16} />
              خروج
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
