"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, User, Phone, Mail, MapPin, Save, LogOut, Camera, Trash2, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { broadcastAuthChange, useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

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
    playClickTick();
    try {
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
        playSuccessChime();
        showToast("success", "تصویر پروفایل با موفقیت ذخیره شد");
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
    playClickTick();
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
    playClickTick();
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
        syncLocalUser({
          firstName: data.data.firstName,
          lastName: data.data.lastName,
          email: data.data.email,
        });
        setDraft(null);
        playSuccessChime();
        showToast("success", "پروفایل با موفقیت به‌روزرسانی شد");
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
    session.logout();
    router.push("/");
  };

  const roleLabels: Record<string, string> = {
    client: "کارفرما / مشتری",
    specialist: "متخصص تایید شده",
    admin: "مدیر سیستم",
    super_admin: "مدیر ارشد",
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>صفحه اصلی</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <User size={16} className="text-blue-400" />
            <span>تنظیمات حساب کاربری و پروفایل</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {/* Profile Header Card */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 flex items-center gap-5">
          <div className="relative shrink-0">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="تصویر پروفایل" className="w-20 h-20 rounded-full object-cover border-2 border-blue-500/40" />
            ) : (
              <div className="w-20 h-20 rounded-full bg-blue-600/20 border-2 border-blue-500/40 flex items-center justify-center text-blue-400 text-2xl font-bold">
                {form.firstName?.[0] || "ک"}
              </div>
            )}
            <div className="absolute -bottom-1 -left-1 flex gap-1">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                aria-label="تغییر تصویر"
                className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-white shadow-lg hover:bg-blue-500 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Camera size={12} aria-hidden="true" />
              </button>
              {avatar && (
                <button
                  onClick={handleAvatarRemove}
                  aria-label="حذف تصویر"
                  className="w-7 h-7 rounded-full bg-red-600 flex items-center justify-center text-white shadow-lg hover:bg-red-500 transition-colors cursor-pointer"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              aria-label="انتخاب تصویر پروفایل"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h2 className="text-xl font-bold text-white truncate">{form.firstName} {form.lastName}</h2>
              <Badge variant={role === "super_admin" || role === "admin" ? "danger" : role === "specialist" ? "info" : "default"}>
                {roleLabels[role] || "کاربر"}
              </Badge>
            </div>
            <p className="text-xs text-zinc-400" dir="ltr">{form.phone}</p>
          </div>
        </div>

        {/* Edit Form */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 space-y-4">
          <h3 className="font-bold text-sm text-zinc-200 mb-2">اطلاعات هویتی و مشخصات فردی</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="نام"
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              icon={<User size={16} />}
              className="bg-zinc-950/60"
            />
            <Input
              label="نام خانوادگی"
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              icon={<User size={16} />}
              className="bg-zinc-950/60"
            />
            <Input
              label="شماره تلفن همراه"
              value={form.phone}
              disabled
              dir="ltr"
              icon={<Phone size={16} />}
              hint="شماره همراه احراز شده غیرقابل تغییر است"
              className="bg-zinc-950/40 text-zinc-400"
            />
            <Input
              label="آدرس ایمیل"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              type="email"
              dir="ltr"
              icon={<Mail size={16} />}
              className="bg-zinc-950/60"
            />
            <Input
              label="کد ملی (اختیاری)"
              value={form.nationalCode}
              onChange={(e) => setForm({ ...form, nationalCode: e.target.value })}
              maxLength={10}
              dir="ltr"
              className="bg-zinc-950/60"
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
            label="نشانی محل سکونت / دفتر"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            icon={<MapPin size={16} />}
            className="bg-zinc-950/60"
          />

          <div className="flex justify-end pt-3">
            <Button onClick={save} loading={saving} className="cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl px-6 text-xs">
              <Save size={15} className="ml-2" />
              ذخیره تغییرات حساب
            </Button>
          </div>
        </div>

        {/* Security & Logout Card */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-white mb-0.5">خروج از حساب کاربری</h3>
              <p className="text-xs text-zinc-400">نشست امن شما در این دستگاه پایان می‌یابد</p>
            </div>
            <Button variant="danger" size="sm" onClick={logout} className="rounded-xl text-xs">
              <LogOut size={14} className="ml-1.5" />
              خروج از حساب
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
