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
  MessageSquare,
  ShieldCheck,
  XCircle,
  Clock,
  Award,
  DollarSign,
  Trash2,
  Calendar,
  BadgeCheck,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { PROVINCE_BY_SLUG, CITY_BY_SLUG } from "@/db/geography";
import { CATEGORIES } from "@/db/taxonomy";
import { useCurrentUser, broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { processImage, uploadImage } from "@/core/utils/image";

// ─── KARIXO SPECIALIST PROFESSIONAL PROFILE ─────────────────────────────────
// Full marketplace identity: avatar management, about, skills, experience,
// certifications, portfolio, pricing, availability — all persisted through
// /api/specialists/me (PostgreSQL).

interface SpecialistProfile {
  id: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  phone: string | null;
  bio: string | null;
  skills: string[];
  experienceYears: number;
  minProjectPrice: number | null;
  hourlyRate: number | null;
  workHours: { days: string[]; start: string; end: string } | null;
  workHistory: Array<{ title: string; period: string; description: string }>;
  isAvailable: boolean;
  verificationStatus: string;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  responseTimeMinutes: number | null;
  trustScore: number;
  provinceId: string | null;
  provinceName: string | null;
  cityId: string | null;
  cityName: string | null;
  address: string | null;
  maxTravelDistance: number | null;
  stats: {
    offersCount: number;
    pendingOffers: number;
    acceptedOffers: number;
    activeProjects: number;
  };
  // M14.1: profile completion + graduated verification level.
  profileCompletion: {
    score: number;
    items: Array<{ key: string; label: string; done: boolean }>;
  };
  verificationLevel: {
    level: "basic" | "verified" | "professional";
    label: string;
    progress: number;
    requirements: Array<{ label: string; done: boolean }>;
  };
  portfolio: Array<{
    id: string;
    title: string;
    description: string | null;
    categoryId: string | null;
    categoryName: string | null;
    imageUrl: string | null;
    projectDate: string | null;
    createdAt: string;
  }>;
  documents: Array<{
    id: string;
    documentType: string;
    fileUrl: string;
    status: string;
    reviewNote: string | null;
    createdAt: string;
  }>;
}

const WEEK_DAYS = [
  { id: "saturday", label: "شنبه" },
  { id: "sunday", label: "یکشنبه" },
  { id: "monday", label: "دوشنبه" },
  { id: "tuesday", label: "سه‌شنبه" },
  { id: "wednesday", label: "چهارشنبه" },
  { id: "thursday", label: "پنجشنبه" },
  { id: "friday", label: "جمعه" },
];

const DOC_LABELS: Record<string, string> = {
  national_card: "کارت ملی",
  selfie: "عکس سلفی با کارت ملی",
  license: "مجوز فعالیت",
  certificate: "گواهینامه تخصصی",
};

export default function SpecialistProfilePage() {
  const { user } = useCurrentUser();
  const [profile, setProfile] = useState<SpecialistProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  // Avatar state.
  const [avatar, setAvatar] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [removeAvatarTarget, setRemoveAvatarTarget] = useState(false);

  // Form state.
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState("");
  const [experienceYears, setExperienceYears] = useState(0);
  const [minProjectPrice, setMinProjectPrice] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);
  const [workDays, setWorkDays] = useState<string[]>(["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"]);
  const [workStart, setWorkStart] = useState("09:00");
  const [workEnd, setWorkEnd] = useState("18:00");
  const [provinceId, setProvinceId] = useState("");
  const [citySlug, setCitySlug] = useState("");
  const [maxTravelDistance, setMaxTravelDistance] = useState(0);
  const [address, setAddress] = useState("");
  const [workHistory, setWorkHistory] = useState<Array<{ title: string; period: string; description: string }>>([]);
  const [historyTitle, setHistoryTitle] = useState("");
  const [historyPeriod, setHistoryPeriod] = useState("");
  const [historyDescription, setHistoryDescription] = useState("");

  // Portfolio state.
  const [portfolioTitle, setPortfolioTitle] = useState("");
  const [portfolioDescription, setPortfolioDescription] = useState("");
  const [portfolioCategory, setPortfolioCategory] = useState("");
  const [portfolioDate, setPortfolioDate] = useState("");
  const [portfolioImage, setPortfolioImage] = useState<string | null>(null);
  const [portfolioUploading, setPortfolioUploading] = useState(false);
  const [portfolioSaving, setPortfolioSaving] = useState(false);
  const [portfolioDeleteTarget, setPortfolioDeleteTarget] = useState<string | null>(null);

  const loadProfile = () => {
    fetch("/api/specialists/me", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) return;
        const p = d.data as SpecialistProfile;
        setProfile(p);
        setAvatar(p.avatarUrl);
        setBio(p.bio ?? "");
        setSkills(p.skills);
        setExperienceYears(p.experienceYears);
        setMinProjectPrice(p.minProjectPrice != null ? String(p.minProjectPrice) : "");
        setHourlyRate(p.hourlyRate != null ? String(p.hourlyRate) : "");
        setIsAvailable(p.isAvailable);
        setWorkDays(p.workHours?.days ?? ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"]);
        setWorkStart(p.workHours?.start ?? "09:00");
        setWorkEnd(p.workHours?.end ?? "18:00");
        setProvinceId(p.provinceId ?? "");
        setCitySlug(p.cityId ?? "");
        setMaxTravelDistance(p.maxTravelDistance ?? 0);
        setAddress(p.address ?? "");
        setWorkHistory(p.workHistory);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProfile();
  }, []);

  // ── Avatar ──────────────────────────────────────────────────────────────
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    try {
      const processed = await processImage(file, { maxDimension: 512, quality: 0.82 });
      setAvatarPreview(processed.url);
      const url = await uploadImage(processed.blob, "avatars", authHeaders);
      if (!url) {
        showToast("error", "خطا در بارگذاری تصویر");
        return;
      }
      const res = await fetch("/api/specialists/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ avatarUrl: url }),
      });
      const data = await res.json();
      if (res.ok) {
        setAvatar(url);
        showToast("success", "تصویر پروفایل به‌روزرسانی شد");
        // Keep the shared session identity in sync.
        try {
          const stored = window.localStorage.getItem("karixo_user");
          if (stored) {
            const parsed = JSON.parse(stored);
            parsed.avatarUrl = url;
            window.localStorage.setItem("karixo_user", JSON.stringify(parsed));
            broadcastAuthChange();
          }
        } catch {
          /* non-fatal */
        }
      } else {
        showToast("error", data.message || "خطا در ذخیره تصویر");
      }
    } catch {
      showToast("error", "فایل تصویر معتبر نیست");
    } finally {
      setAvatarUploading(false);
      setAvatarPreview(null);
      e.target.value = "";
    }
  };

  const handleAvatarRemove = async () => {
    try {
      const res = await fetch("/api/specialists/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ avatarUrl: null }),
      });
      if (res.ok) {
        setAvatar(null);
        setRemoveAvatarTarget(false);
        showToast("success", "تصویر پروفایل حذف شد");
        try {
          const stored = window.localStorage.getItem("karixo_user");
          if (stored) {
            const parsed = JSON.parse(stored);
            parsed.avatarUrl = null;
            window.localStorage.setItem("karixo_user", JSON.stringify(parsed));
            broadcastAuthChange();
          }
        } catch {
          /* non-fatal */
        }
      } else {
        showToast("error", "خطا در حذف تصویر");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  // ── Skills ──────────────────────────────────────────────────────────────
  const addSkill = () => {
    const skill = newSkill.trim();
    if (skill && !skills.includes(skill)) {
      setSkills([...skills, skill]);
      setNewSkill("");
    }
  };

  const removeSkill = (s: string) => setSkills(skills.filter((k) => k !== s));

  // ── Work history ────────────────────────────────────────────────────────
  const addHistory = () => {
    const title = historyTitle.trim();
    if (!title) {
      showToast("error", "عنوان سابقه الزامی است");
      return;
    }
    setWorkHistory([
      ...workHistory,
      { title, period: historyPeriod.trim(), description: historyDescription.trim() },
    ]);
    setHistoryTitle("");
    setHistoryPeriod("");
    setHistoryDescription("");
  };

  const removeHistory = (index: number) =>
    setWorkHistory(workHistory.filter((_, i) => i !== index));

  // ── Portfolio ───────────────────────────────────────────────────────────
  const handlePortfolioImage = async (file: File) => {
    setPortfolioUploading(true);
    try {
      const processed = await processImage(file, { maxDimension: 1280, quality: 0.82 });
      const url = await uploadImage(processed.blob, "portfolio", authHeaders);
      if (url) {
        setPortfolioImage(url);
        showToast("success", "تصویر نمونه‌کار بارگذاری شد");
      } else {
        showToast("error", "خطا در بارگذاری تصویر");
      }
    } catch {
      showToast("error", "فایل تصویر معتبر نیست");
    } finally {
      setPortfolioUploading(false);
    }
  };

  const addPortfolio = async () => {
    if (!portfolioTitle.trim()) {
      showToast("error", "عنوان نمونه‌کار الزامی است");
      return;
    }
    setPortfolioSaving(true);
    try {
      const res = await fetch("/api/specialists/me/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          title: portfolioTitle.trim(),
          description: portfolioDescription.trim(),
          categoryId: portfolioCategory || undefined,
          imageUrl: portfolioImage,
          projectDate: portfolioDate ? new Date(portfolioDate).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "نمونه‌کار افزوده شد");
        setPortfolioTitle("");
        setPortfolioDescription("");
        setPortfolioCategory("");
        setPortfolioDate("");
        setPortfolioImage(null);
        loadProfile();
      } else {
        showToast("error", data.message || "خطا در ثبت نمونه‌کار");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setPortfolioSaving(false);
    }
  };

  const deletePortfolio = async () => {
    if (!portfolioDeleteTarget) return;
    try {
      const res = await fetch(`/api/specialists/me/portfolio/${portfolioDeleteTarget}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        showToast("success", "نمونه‌کار حذف شد");
        setPortfolioDeleteTarget(null);
        loadProfile();
      } else {
        showToast("error", "خطا در حذف نمونه‌کار");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  // ── Save profile ────────────────────────────────────────────────────────
  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/specialists/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          bio,
          skills,
          experienceYears,
          minProjectPrice: minProjectPrice ? Number(minProjectPrice) : undefined,
          hourlyRate: hourlyRate ? Number(hourlyRate) : undefined,
          isAvailable,
          workHours:
            workDays.length > 0 ? { days: workDays, start: workStart, end: workEnd } : null,
          workHistory,
          provinceId,
          cityId: citySlug,
          maxTravelDistance,
          address,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پروفایل با موفقیت به‌روزرسانی شد");
        setEditing(false);
        loadProfile();
      } else {
        showToast("error", data.message || "خطا در ذخیره پروفایل");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-text-secondary">در حال بارگذاری...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center flex-col gap-4">
        <p className="text-text-secondary">پروفایل متخصص یافت نشد</p>
        <Link href="/specialist/dashboard"><Button>بازگشت</Button></Link>
      </div>
    );
  }

  const isVerified = profile.verificationStatus === "approved";

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پروفایل حرفه‌ای</h1>
          <Link href={`/specialists/${profile.id}`}>
            <Button size="sm" variant="outline">
              <BadgeCheck size={14} />
              نمای عمومی
            </Button>
          </Link>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* ── Profile header ─────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-accent to-[#1d4ed8] flex items-center justify-center text-white text-3xl font-bold overflow-hidden">
                {(avatar || avatarPreview) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarPreview || avatar || ""}
                    alt="تصویر پروفایل"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  user?.firstName?.[0] || "م"
                )}
              </div>
              <label className="absolute bottom-0 left-0 w-8 h-8 rounded-full bg-accent flex items-center justify-center text-white shadow-lg hover:bg-accent-hover transition-colors cursor-pointer">
                {avatarUploading ? (
                  <span className="animate-spin inline-block text-xs">◌</span>
                ) : (
                  <Camera size={14} aria-hidden="true" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarChange}
                  disabled={avatarUploading}
                />
              </label>
            </div>
            <div className="flex-1 text-center sm:text-right">
              <div className="flex items-center gap-2 justify-center sm:justify-start mb-1 flex-wrap">
                <h2 className="text-xl font-bold">
                  {profile.firstName} {profile.lastName}
                </h2>
                {isVerified && (
                  <Badge variant="success">
                    <CheckCircle size={12} className="ml-1" />
                    متخصص تایید شده
                  </Badge>
                )}
                {/* M14.1: graduated verification level */}
                <Badge
                  variant={
                    profile.verificationLevel.level === "professional"
                      ? "success"
                      : profile.verificationLevel.level === "verified"
                      ? "info"
                      : "default"
                  }
                >
                  <ShieldCheck size={12} className="ml-1" />
                  سطح {profile.verificationLevel.label}
                </Badge>
              </div>
              <div className="flex items-center gap-4 justify-center sm:justify-start text-sm text-text-secondary flex-wrap">
                <span className="flex items-center gap-1">
                  <Star size={14} className="fill-warning text-warning" aria-hidden="true" />
                  {profile.rating > 0
                    ? profile.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })
                    : "—"}{" "}
                  ({profile.totalReviews.toLocaleString("fa-IR")} نظر)
                </span>
                <span>•</span>
                <span>{profile.completedJobs.toLocaleString("fa-IR")} پروژه موفق</span>
                <span>•</span>
                <span>
                  {profile.responseTimeMinutes
                    ? `پاسخگویی کمتر از ${profile.responseTimeMinutes.toLocaleString("fa-IR")} دقیقه`
                    : "سرعت پاسخگویی: —"}
                </span>
              </div>
              <div className="flex items-center gap-2 justify-center sm:justify-start mt-2 flex-wrap">
                <Badge variant="info">
                  <ShieldCheck size={12} className="ml-1" />
                  اعتماد {profile.trustScore} از ۱۰۰
                </Badge>
                <span
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
                    isAvailable
                      ? "bg-success/10 text-success border-success/30"
                      : "bg-bg text-text-muted border-border"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isAvailable ? "bg-success" : "bg-text-muted"}`} />
                  {isAvailable ? "آماده دریافت پروژه" : "غیرفعال (تعطیل)"}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              {avatar && (
                <Button variant="ghost" size="sm" className="text-danger" onClick={() => setRemoveAvatarTarget(true)}>
                  <Trash2 size={14} />
                  حذف تصویر
                </Button>
              )}
              <Button
                variant={editing ? "success" : "outline"}
                onClick={() => (editing ? handleSave() : setEditing(true))}
                loading={saving}
              >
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
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            {
              label: "امتیاز",
              value: profile.rating > 0 ? profile.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) : "—",
              icon: <Star size={20} className="mx-auto text-warning" />,
            },
            {
              label: "پروژه‌های فعال",
              value: profile.stats.activeProjects.toLocaleString("fa-IR"),
              icon: <Briefcase size={20} className="mx-auto text-accent" />,
            },
            {
              label: "پیشنهادهای ارسالی",
              value: profile.stats.offersCount.toLocaleString("fa-IR"),
              icon: <MessageSquare size={20} className="mx-auto text-warning" />,
            },
            {
              label: "سابقه کار",
              value: `${profile.experienceYears.toLocaleString("fa-IR")} سال`,
              icon: <Award size={20} className="mx-auto text-success" />,
            },
          ].map((s, i) => (
            <div key={i} className="bg-surface border border-border rounded-2xl p-4 text-center">
              <div className="mb-1">{s.icon}</div>
              <div className="font-bold text-lg">{s.value}</div>
              <div className="text-xs text-text-muted mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* ── Profile completion (M14.1) ─────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h3 className="font-bold text-sm text-text-secondary">تکمیل پروفایل حرفه‌ای</h3>
            <span className="font-black text-lg text-accent" dir="ltr">
              {profile.profileCompletion.score.toLocaleString("fa-IR")}٪
            </span>
          </div>
          <div className="h-2.5 bg-bg rounded-full overflow-hidden mb-4">
            <div
              className="h-full bg-gradient-to-l from-accent to-[#1d4ed8] transition-all"
              style={{ width: `${profile.profileCompletion.score}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {profile.profileCompletion.items.map((item) => (
              <span
                key={item.key}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
                  item.done
                    ? "bg-success/10 text-success border-success/25"
                    : "bg-bg text-text-muted border-border"
                }`}
              >
                {item.done ? <CheckCircle size={12} /> : <XCircle size={12} />}
                {item.label}
              </span>
            ))}
          </div>
          {profile.profileCompletion.score < 100 && (
            <div className="mt-4 flex items-center justify-between gap-3 flex-wrap bg-bg border border-border rounded-2xl p-3">
              <p className="text-xs text-text-secondary">
                با تکمیل موارد باقیمانده، شانس انتخاب شما در بازار افزایش می‌یابد.
              </p>
              <Button size="sm" onClick={() => setEditing(true)}>
                تکمیل پروفایل
              </Button>
            </div>
          )}
        </div>

        {/* ── About me ───────────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <h3 className="font-bold text-sm text-text-secondary mb-3">درباره من</h3>
          {editing ? (
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={4}
              className="w-full bg-bg border border-border rounded-xl px-4 py-3 text-sm outline-none focus:border-accent resize-none"
            />
          ) : (
            <p className="text-sm leading-relaxed text-text">{profile.bio || "—"}</p>
          )}
        </div>

        {/* ── Skills ─────────────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-sm text-text-secondary">مهارت‌ها و تخصص‌ها</h3>
            <span className="text-xs text-text-muted">{skills.length.toLocaleString("fa-IR")} مهارت</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {skills.map((skill) => (
              <div key={skill} className="inline-flex items-center gap-2 px-3 py-1.5 bg-accent/10 text-accent rounded-full text-xs font-medium border border-accent/20">
                {skill}
                {editing && (
                  <button onClick={() => removeSkill(skill)} className="hover:text-danger" aria-label={`حذف ${skill}`}>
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
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addSkill())}
                placeholder="مهارت جدید..."
                className="flex-1 bg-bg border border-border rounded-xl px-4 py-2 text-sm outline-none focus:border-accent"
              />
              <Button size="sm" onClick={addSkill}>
                <Plus size={14} />
                افزودن
              </Button>
            </div>
          )}
        </div>

        {/* ── Experience ─────────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <h3 className="font-bold text-sm text-text-secondary mb-4">تجربه کاری</h3>
          {editing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <Input
                label="سال‌های سابقه کار"
                type="number"
                value={experienceYears}
                onChange={(e) => setExperienceYears(Number(e.target.value))}
                min={0}
                max={60}
              />
            </div>
          )}
          <div className="space-y-3">
            {workHistory.length === 0 && (
              <p className="text-xs text-text-muted">سابقه کاری ثبت نشده است.</p>
            )}
            {workHistory.map((h, i) => (
              <div key={i} className="flex items-start justify-between gap-3 bg-bg border border-border rounded-2xl p-4">
                <div>
                  <div className="text-sm font-medium">{h.title}</div>
                  <div className="text-xs text-text-muted mt-0.5">{h.period}</div>
                  {h.description && (
                    <p className="text-xs text-text-secondary mt-1 leading-relaxed">{h.description}</p>
                  )}
                </div>
                {editing && (
                  <button onClick={() => removeHistory(i)} className="text-danger hover:opacity-70" aria-label="حذف سابقه">
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {editing && (
            <div className="mt-4 space-y-3 border-t border-border pt-4">
              <Input
                placeholder="عنوان سابقه (مثلا: همکاری با مجموعه تهران‌سرما)"
                value={historyTitle}
                onChange={(e) => setHistoryTitle(e.target.value)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  placeholder="بازه زمانی (مثلا: ۱۳۹۸ تا ۱۴۰۱)"
                  value={historyPeriod}
                  onChange={(e) => setHistoryPeriod(e.target.value)}
                />
                <Input
                  placeholder="توضیح کوتاه"
                  value={historyDescription}
                  onChange={(e) => setHistoryDescription(e.target.value)}
                />
              </div>
              <Button size="sm" variant="outline" onClick={addHistory}>
                <Plus size={14} />
                افزودن سابقه
              </Button>
            </div>
          )}
        </div>

        {/* ── Certifications ─────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-sm text-text-secondary">گواهینامه‌ها و مدارک</h3>
            <Link href="/specialist/verification" className="text-sm text-accent hover:underline">
              مدیریت مدارک
            </Link>
          </div>
          {profile.documents.length === 0 ? (
            <p className="text-xs text-text-muted">
              مدرکی بارگذاری نشده است. از بخش احراز هویت، مدارک و گواهینامه‌ها را بارگذاری کنید.
            </p>
          ) : (
            <div className="space-y-2">
              {profile.documents.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between gap-3 bg-bg border border-border rounded-2xl p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center text-accent shrink-0">
                      <Award size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{DOC_LABELS[doc.documentType] || doc.documentType}</div>
                      <div className="text-[10px] text-text-muted">{formatJalaliDate(doc.createdAt)}</div>
                    </div>
                  </div>
                  <Badge
                    variant={doc.status === "approved" ? "success" : doc.status === "rejected" ? "danger" : "warning"}
                    size="sm"
                  >
                    {doc.status === "approved" ? "تایید شده" : doc.status === "rejected" ? "رد شده" : "در حال بررسی"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Portfolio ──────────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <h3 className="font-bold text-sm text-text-secondary mb-4">نمونه‌کارها</h3>

          {/* Add form */}
          <div className="bg-bg border border-border rounded-2xl p-4 mb-4 space-y-3">
            <div className="flex items-center gap-3">
              <label className="w-full sm:w-auto flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm text-text-secondary hover:border-border-light cursor-pointer bg-surface">
                {portfolioUploading ? (
                  <span className="animate-spin inline-block">◌</span>
                ) : (
                  <Upload size={14} />
                )}
                {portfolioImage ? "تغییر تصویر" : "بارگذاری تصویر"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={portfolioUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handlePortfolioImage(file);
                    e.target.value = "";
                  }}
                />
              </label>
              {portfolioImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={portfolioImage} alt="پیش‌نمایش نمونه‌کار" className="w-14 h-14 rounded-xl object-cover border border-border" />
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                placeholder="عنوان نمونه‌کار (الزامی)"
                value={portfolioTitle}
                onChange={(e) => setPortfolioTitle(e.target.value)}
              />
              <Input
                type="date"
                dir="ltr"
                placeholder="تاریخ پروژه"
                value={portfolioDate}
                onChange={(e) => setPortfolioDate(e.target.value)}
              />
            </div>
            <select
              value={portfolioCategory}
              onChange={(e) => setPortfolioCategory(e.target.value)}
              className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent text-text-secondary"
            >
              <option value="">دسته‌بندی (اختیاری)</option>
              {CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
            <textarea
              value={portfolioDescription}
              onChange={(e) => setPortfolioDescription(e.target.value)}
              rows={2}
              placeholder="توضیح کوتاه درباره پروژه..."
              className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent resize-none"
            />
            <Button size="sm" loading={portfolioSaving} onClick={addPortfolio} disabled={!portfolioTitle.trim()}>
              <Plus size={14} />
              افزودن نمونه‌کار
            </Button>
          </div>

          {profile.portfolio.length === 0 ? (
            <p className="text-xs text-text-muted">نمونه‌کاری ثبت نشده است.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {profile.portfolio.map((item) => (
                <div key={item.id} className="bg-bg border border-border rounded-2xl overflow-hidden">
                  {item.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt={item.title} className="w-full h-36 object-cover" />
                  )}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm">{item.title}</h4>
                        {item.categoryName && (
                          <Badge variant="info" size="sm" className="mt-1">{item.categoryName}</Badge>
                        )}
                      </div>
                      <button
                        onClick={() => setPortfolioDeleteTarget(item.id)}
                        className="text-danger hover:opacity-70 shrink-0"
                        aria-label="حذف نمونه‌کار"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {item.description && (
                      <p className="text-xs text-text-secondary mt-2 leading-relaxed">{item.description}</p>
                    )}
                    {item.projectDate && (
                      <p className="text-[10px] text-text-muted mt-2 flex items-center gap-1">
                        <Calendar size={10} />
                        {formatJalaliDate(item.projectDate)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Pricing ────────────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <h3 className="font-bold text-sm text-text-secondary mb-4">قیمت‌گذاری</h3>
          {editing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="حداقل قیمت پروژه (تومان)"
                type="number"
                value={minProjectPrice}
                onChange={(e) => setMinProjectPrice(e.target.value)}
                dir="ltr"
                hint="در پروفایل عمومی نمایش داده می‌شود"
              />
              <Input
                label="قیمت ساعتی (تومان)"
                type="number"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                dir="ltr"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-success">
                  <DollarSign size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">حداقل قیمت پروژه</div>
                  <div className="text-sm font-medium">
                    {profile.minProjectPrice != null
                      ? profile.minProjectPrice.toLocaleString("fa-IR")
                      : "—"}{" "}
                    تومان
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-warning">
                  <Clock size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">قیمت ساعتی</div>
                  <div className="text-sm font-medium">
                    {profile.hourlyRate != null ? profile.hourlyRate.toLocaleString("fa-IR") : "—"} تومان
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Availability ───────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <h3 className="font-bold text-sm text-text-secondary mb-4">دسترس‌پذیری</h3>
          {editing ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-bg border border-border rounded-2xl p-4">
                <div>
                  <div className="text-sm font-medium">وضعیت آماده دریافت پروژه</div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {isAvailable ? "در جستجوی کاریکسو نمایش داده می‌شوید" : "پروفایل شما در بازار نمایش داده نمی‌شود"}
                  </div>
                </div>
                <button
                  onClick={() => setIsAvailable((v) => !v)}
                  className={`relative w-12 h-7 rounded-full transition-colors ${isAvailable ? "bg-success" : "bg-border"}`}
                  aria-label="تغییر وضعیت دسترس‌پذیری"
                >
                  <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${isAvailable ? "left-1" : "left-6"}`} />
                </button>
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">روزهای کاری</label>
                <div className="flex flex-wrap gap-2">
                  {WEEK_DAYS.map((day) => (
                    <button
                      key={day.id}
                      onClick={() =>
                        setWorkDays((prev) =>
                          prev.includes(day.id)
                            ? prev.filter((d) => d !== day.id)
                            : [...prev, day.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        workDays.includes(day.id)
                          ? "bg-accent/15 text-accent border-accent/30"
                          : "bg-bg text-text-muted border-border"
                      }`}
                    >
                      {day.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="شروع کار"
                  type="time"
                  value={workStart}
                  onChange={(e) => setWorkStart(e.target.value)}
                  dir="ltr"
                />
                <Input
                  label="پایان کار"
                  type="time"
                  value={workEnd}
                  onChange={(e) => setWorkEnd(e.target.value)}
                  dir="ltr"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl bg-bg flex items-center justify-center ${isAvailable ? "text-success" : "text-text-muted"}`}>
                  <CheckCircle size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">وضعیت</div>
                  <div className="text-sm font-medium">{isAvailable ? "آماده دریافت پروژه" : "غیرفعال"}</div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-accent">
                  <Calendar size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">روزهای کاری</div>
                  <div className="text-sm font-medium">
                    {profile.workHours?.days?.length
                      ? `${profile.workHours.days.length.toLocaleString("fa-IR")} روز در هفته`
                      : "—"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-warning">
                  <Clock size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">ساعات کاری</div>
                  <div className="text-sm font-medium">
                    {profile.workHours ? `${profile.workHours.start} تا ${profile.workHours.end}` : "—"}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Work info ──────────────────────────────────────────────────── */}
        <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
          <h3 className="font-bold text-sm text-text-secondary mb-2">اطلاعات کاری</h3>
          {editing ? (
            <div className="space-y-4">
              <LocationPicker
                provinceSlug={provinceId}
                citySlug={citySlug}
                onChange={({ provinceSlug, citySlug }) => {
                  setProvinceId(provinceSlug);
                  setCitySlug(citySlug);
                }}
                provinceLabel="استان فعالیت"
                cityLabel="شهر فعالیت"
                required
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="محدوده فعالیت (کیلومتر)"
                  type="number"
                  value={maxTravelDistance}
                  onChange={(e) => setMaxTravelDistance(Number(e.target.value))}
                  hint="شعاعی که برای ارائه خدمات سفر می‌کنید"
                />
              </div>
              <Input
                label="آدرس"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-accent">
                  <MapPin size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">محل فعالیت</div>
                  <div className="text-sm font-medium">
                    {profile.cityName || CITY_BY_SLUG.get(profile.cityId ?? "")?.name || "—"}
                    {(profile.provinceName || PROVINCE_BY_SLUG.get(profile.provinceId ?? "")?.name)
                      ? `، ${profile.provinceName || PROVINCE_BY_SLUG.get(profile.provinceId ?? "")?.name}`
                      : ""}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-warning">
                  <Briefcase size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">محدوده فعالیت</div>
                  <div className="text-sm font-medium">
                    {profile.maxTravelDistance ? `تا ${profile.maxTravelDistance.toLocaleString("fa-IR")} کیلومتر` : "—"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-success">
                  <User size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">تلفن تماس</div>
                  <div className="text-sm font-medium" dir="ltr">{profile.phone || "—"}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={removeAvatarTarget}
        onClose={() => setRemoveAvatarTarget(false)}
        onConfirm={handleAvatarRemove}
        title="حذف تصویر پروفایل"
        description="تصویر فعلی پروفایل شما حذف می‌شود."
        confirmText="حذف تصویر"
        variant="danger"
      />
      <ConfirmDialog
        open={portfolioDeleteTarget !== null}
        onClose={() => setPortfolioDeleteTarget(null)}
        onConfirm={deletePortfolio}
        title="حذف نمونه‌کار"
        description="این نمونه‌کار از پروفایل عمومی شما حذف می‌شود."
        confirmText="حذف"
        variant="danger"
      />
    </div>
  );
}
