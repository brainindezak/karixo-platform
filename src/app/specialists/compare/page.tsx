"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, X, Star, Award, Clock, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatToman } from "@/core/utils/jalali";

interface Specialist {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  skills: string[];
  provinceName: string;
  isVerified: boolean;
  experienceYears: number;
  responseTimeMinutes: number;
  basePrice: number;
}

const MOCK_SPECIALISTS: Specialist[] = [
  { id: "spc_001", firstName: "حسین", lastName: "رضایی", avatarUrl: null, rating: 4.7, totalReviews: 128, completedJobs: 230, skills: ["تعمیر کولر گازی", "تعمیر کولر آبی"], provinceName: "تهران", isVerified: true, experienceYears: 10, responseTimeMinutes: 15, basePrice: 350000 },
  { id: "spc_002", firstName: "مهدی", lastName: "کریمی", avatarUrl: null, rating: 4.9, totalReviews: 340, completedJobs: 560, skills: ["نظافت منزل", "قالیشویی"], provinceName: "البرز", isVerified: true, experienceYears: 8, responseTimeMinutes: 10, basePrice: 450000 },
  { id: "spc_003", firstName: "رضا", lastName: "احمدی", avatarUrl: null, rating: 4.5, totalReviews: 85, completedJobs: 142, skills: ["تعمیر موبایل"], provinceName: "تهران", isVerified: true, experienceYears: 6, responseTimeMinutes: 30, basePrice: 500000 },
  { id: "spc_004", firstName: "علی", lastName: "کاظمی", avatarUrl: null, rating: 4.8, totalReviews: 210, completedJobs: 380, skills: ["مکانیک خودرو"], provinceName: "اصفهان", isVerified: true, experienceYears: 15, responseTimeMinutes: 20, basePrice: 400000 },
];

export default function CompareSpecialistsPage() {
  const [selected, setSelected] = useState<string[]>([]);
  // Static seed list — initialize state directly instead of syncing from an effect.
  const [specialists] = useState<Specialist[]>(MOCK_SPECIALISTS);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((s) => s !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const selectedSpecialists = specialists.filter((s) => selected.includes(s.id));

  return (
    <div className="min-h-screen bg-bg pb-20">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialists" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">مقایسه متخصصین</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Selection */}
        <section>
          <h2 className="text-xl font-bold mb-4">انتخاب متخصصین برای مقایسه (حداکثر ۳)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {specialists.map((spc) => (
              <button
                key={spc.id}
                onClick={() => toggleSelect(spc.id)}
                className={`bg-surface border rounded-3xl p-5 text-right transition-all ${
                  selected.includes(spc.id)
                    ? "border-accent ring-2 ring-accent/20"
                    : "border-border hover:border-border-light"
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <Avatar src={spc.avatarUrl} alt={`${spc.firstName} ${spc.lastName}`} size="md" />
                  {selected.includes(spc.id) ? (
                    <Check size={18} className="text-success" />
                  ) : (
                    <div className="w-5 h-5 rounded-full border-2 border-border-light" />
                  )}
                </div>
                <h3 className="font-bold text-sm mb-1">{spc.firstName} {spc.lastName}</h3>
                <div className="flex items-center gap-1 text-xs text-text-secondary mb-2">
                  <Star size={12} className="fill-warning text-warning" />
                  {spc.rating.toFixed(1)} ({spc.totalReviews})
                </div>
                <Badge variant={spc.isVerified ? "success" : "default"} size="sm">
                  {spc.isVerified ? "تایید شده" : "در انتظار"}
                </Badge>
              </button>
            ))}
          </div>
        </section>

        {/* Comparison Table */}
        {selectedSpecialists.length >= 2 ? (
          <section>
            <h2 className="text-xl font-bold mb-4">جدول مقایسه</h2>
            <div className="bg-surface border border-border rounded-3xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-right px-4 py-3 font-medium text-text-secondary">ویژگی</th>
                    {selectedSpecialists.map((spc) => (
                      <th key={spc.id} className="px-4 py-3">
                        <div className="flex flex-col items-center gap-2">
                          <Avatar src={spc.avatarUrl} alt={`${spc.firstName} ${spc.lastName}`} size="md" />
                          <span className="font-bold">{spc.firstName}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: "امتیاز", render: (s: Specialist) => (
                      <span className="flex items-center gap-1 justify-center">
                        <Star size={14} className="fill-warning text-warning" />
                        {s.rating.toFixed(1)}
                      </span>
                    )},
                    { label: "تعداد نظرات", render: (s: Specialist) => s.totalReviews.toLocaleString("fa-IR") },
                    { label: "کارهای تکمیل شده", render: (s: Specialist) => s.completedJobs.toLocaleString("fa-IR") },
                    { label: "سابقه کار", render: (s: Specialist) => `${s.experienceYears.toLocaleString("fa-IR")} سال` },
                    { label: "زمان پاسخ", render: (s: Specialist) => `${s.responseTimeMinutes.toLocaleString("fa-IR")} دقیقه` },
                    { label: "شروع قیمت", render: (s: Specialist) => (
                      <span className="font-bold text-success">{formatToman(s.basePrice)}</span>
                    )},
                    { label: "احراز هویت", render: (s: Specialist) => (
                      s.isVerified ? <Check size={18} className="text-success" /> : <X size={18} className="text-danger" />
                    )},
                    { label: "مهارت‌ها", render: (s: Specialist) => (
                      <div className="flex flex-wrap gap-1 justify-center">
                        {s.skills.slice(0, 2).map((skill) => (
                          <Badge key={skill} variant="default" size="sm">{skill}</Badge>
                        ))}
                      </div>
                    )},
                  ].map((row) => (
                    <tr key={row.label} className="border-b border-border last:border-0">
                      <td className="px-4 py-3 font-medium text-text-secondary">{row.label}</td>
                      {selectedSpecialists.map((spc) => (
                        <td key={spc.id} className="px-4 py-3 text-center">
                          {row.render(spc)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <EmptyState
            icon="📊"
            title="حداقل ۲ متخصص انتخاب کنید"
            description="برای مشاهده جدول مقایسه، حداقل ۲ متخصص را انتخاب کنید"
          />
        )}
      </main>
    </div>
  );
}


