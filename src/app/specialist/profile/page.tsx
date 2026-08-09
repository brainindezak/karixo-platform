"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  User,
  Briefcase,
  MapPin,
  Star,
  CheckCircle,
  Edit,
  Plus,
  X,
  Save,
  Camera,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { PROVINCE_BY_SLUG, CITY_BY_SLUG } from "@/db/geography";

export default function SpecialistProfilePage() {
  const [user, setUser] = useState<{ firstName?: string; lastName?: string }>({});
  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState({
    bio: "متخصص با تجربه در تعمیر انواع کولر گازی و آبی. بیش از ۱۰ سال سابقه کار در تهران و کرج. ارائه گارانتی معتبر روی تمامی خدمات.",
    experienceYears: 10,
    provinceId: "tehran",
    citySlug: "tehran-city-0",
    serviceRadiusKm: 25,
    address: "تهران، خیابان ولیعصر",
    skills: ["تعمیر کولر گازی", "تعمیر کولر آبی", "نصب کولر", "شارژ گاز کولر", "سرویس دوره‌ای"],
  });
  const [newSkill, setNewSkill] = useState("");

  useEffect(() => {
    const stored = localStorage.getItem("karixo_user");
    if (stored) setUser(JSON.parse(stored));
  }, []);

  const addSkill = () => {
    if (newSkill.trim() && !profile.skills.includes(newSkill.trim())) {
      setProfile({ ...profile, skills: [...profile.skills, newSkill.trim()] });
      setNewSkill("");
    }
  };

  const removeSkill = (s: string) => {
    setProfile({ ...profile, skills: profile.skills.filter((k) => k !== s) });
  };

  const handleSave = () => {
    showToast("success", "پروفایل با موفقیت به‌روز شد");
    setEditing(false);
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پروفایل من</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header Card */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] flex items-center justify-center text-white text-3xl font-bold">
                {user.firstName?.[0] || "م"}
              </div>
              <button className="absolute bottom-0 left-0 w-8 h-8 rounded-full bg-[#3b82f6] flex items-center justify-center text-white shadow-lg hover:bg-[#2563eb] transition-colors">
                <Camera size={14} />
              </button>
            </div>
            <div className="flex-1 text-center sm:text-right">
              <div className="flex items-center gap-2 justify-center sm:justify-start mb-1">
                <h2 className="text-xl font-bold">{user.firstName || "متخصص"} {user.lastName || ""}</h2>
                <Badge variant="success">
                  <CheckCircle size={12} className="ml-1" />
                  احراز شده
                </Badge>
              </div>
              <div className="flex items-center gap-4 justify-center sm:justify-start text-sm text-[#a1a1aa]">
                <span className="flex items-center gap-1">
                  <Star size={14} className="fill-[#f59e0b] text-[#f59e0b]" />
                  ۴.۷ (۱۲۸ نظر)
                </span>
                <span>•</span>
                <span>۲۳۰ کار موفق</span>
              </div>
            </div>
            <Button variant={editing ? "success" : "outline"} onClick={() => editing ? handleSave() : setEditing(true)}>
              {editing ? (
                <>
                  <Save size={16} />
                  ذخیره
                </>
              ) : (
                <>
                  <Edit size={16} />
                  ویرایش
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Bio */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <h3 className="font-bold text-sm text-[#a1a1aa] mb-3">درباره من</h3>
          {editing ? (
            <textarea
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
              rows={4}
              className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-sm outline-none focus:border-[#3b82f6] resize-none"
            />
          ) : (
            <p className="text-sm leading-relaxed text-[#fafafa]">{profile.bio}</p>
          )}
        </div>

        {/* Skills */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-sm text-[#a1a1aa]">مهارت‌ها و تخصص‌ها</h3>
            <span className="text-xs text-[#71717a]">{profile.skills.length.toLocaleString("fa-IR")} مهارت</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((skill) => (
              <div key={skill} className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#3b82f6]/10 text-[#3b82f6] rounded-full text-xs font-medium border border-[#3b82f6]/20">
                {skill}
                {editing && (
                  <button onClick={() => removeSkill(skill)} className="hover:text-[#ef4444]">
                    <X size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {editing && (
            <div className="mt-4 flex gap-2">
              <input
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addSkill()}
                placeholder="مهارت جدید..."
                className="flex-1 bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-2 text-sm outline-none focus:border-[#3b82f6]"
              />
              <Button size="sm" onClick={addSkill}>
                <Plus size={14} />
                افزودن
              </Button>
            </div>
          )}
        </div>

        {/* Details */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 space-y-4">
          <h3 className="font-bold text-sm text-[#a1a1aa] mb-2">اطلاعات کاری</h3>
          {editing ? (
            <div className="space-y-4">
              {/* Province + city stay in sync through the shared picker. */}
              <LocationPicker
                provinceSlug={profile.provinceId}
                citySlug={profile.citySlug}
                onChange={({ provinceSlug, citySlug }) =>
                  setProfile({ ...profile, provinceId: provinceSlug, citySlug })
                }
                provinceLabel="استان فعالیت"
                cityLabel="شهر فعالیت"
                required
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="سال‌های سابقه کار"
                  type="number"
                  value={profile.experienceYears}
                  onChange={(e) =>
                    setProfile({ ...profile, experienceYears: Number(e.target.value) })
                  }
                />
                <Input
                  label="محدوده فعالیت (کیلومتر)"
                  type="number"
                  value={profile.serviceRadiusKm}
                  onChange={(e) =>
                    setProfile({ ...profile, serviceRadiusKm: Number(e.target.value) })
                  }
                  hint="شعاعی که برای ارائه خدمات سفر می‌کنید"
                />
              </div>

              <Input
                label="آدرس"
                value={profile.address}
                onChange={(e) => setProfile({ ...profile, address: e.target.value })}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#09090b] flex items-center justify-center text-[#3b82f6]">
                  <Briefcase size={18} />
                </div>
                <div>
                  <div className="text-xs text-[#71717a]">سابقه کار</div>
                  <div className="text-sm font-medium">
                    {profile.experienceYears.toLocaleString("fa-IR")} سال
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#09090b] flex items-center justify-center text-[#22c55e]">
                  <MapPin size={18} />
                </div>
                <div>
                  <div className="text-xs text-[#71717a]">محل فعالیت</div>
                  <div className="text-sm font-medium">
                    {CITY_BY_SLUG.get(profile.citySlug)?.name ?? "—"}
                    {", "}
                    {PROVINCE_BY_SLUG.get(profile.provinceId)?.name ?? "—"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#09090b] flex items-center justify-center text-[#f59e0b]">
                  <MapPin size={18} />
                </div>
                <div>
                  <div className="text-xs text-[#71717a]">محدوده فعالیت</div>
                  <div className="text-sm font-medium">
                    تا {profile.serviceRadiusKm.toLocaleString("fa-IR")} کیلومتر
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: "کار موفق", value: "۲۳۰", icon: "✅" },
            { label: "امتیاز", value: "۴.۷", icon: "⭐" },
            { label: "نرخ پاسخ", value: "۹۸٪", icon: "⚡" },
            { label: "نرخ لغو", value: "۲٪", icon: "📊" },
          ].map((s, i) => (
            <div key={i} className="bg-[#18181b] border border-[#27272a] rounded-2xl p-4 text-center">
              <div className="text-2xl mb-1">{s.icon}</div>
              <div className="font-bold text-lg">{s.value}</div>
              <div className="text-xs text-[#71717a] mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
