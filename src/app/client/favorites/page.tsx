"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Star, MapPin, Briefcase, CheckCircle, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { FavoriteButton } from "@/components/ui/FavoriteButton";

interface Specialist {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  bio: string;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  skills: string[];
  provinceName: string;
  isVerified: boolean;
}

export default function ClientFavoritesPage() {
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [favRes, spcRes] = await Promise.all([
        fetch("/api/favorites").then((r) => r.json()),
        fetch("/api/specialists").then((r) => r.json()),
      ]);

      if (favRes.success && spcRes.success) {
        const ids: string[] = favRes.data.specialistIds;
        setSpecialists((spcRes.data as Specialist[]).filter((s) => ids.includes(s.id)));
      }
    } catch {
      setSpecialists([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            href="/client/dashboard"
            className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]"
          >
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">متخصصین ذخیره‌شده</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : specialists.length === 0 ? (
          <EmptyState
            icon="❤️"
            title="هنوز متخصصی ذخیره نکرده‌اید"
            description="متخصصین مورد علاقه خود را ذخیره کنید تا سریع‌تر به آن‌ها دسترسی داشته باشید"
            action={
              <Link href="/specialists">
                <Button>مشاهده متخصصین</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-[#a1a1aa] mb-2">
              {specialists.length.toLocaleString("fa-IR")} متخصص ذخیره شده
            </p>

            {specialists.map((spc) => (
              <div
                key={spc.id}
                className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all"
              >
                <div className="flex items-start gap-4">
                  <Avatar
                    src={spc.avatarUrl}
                    alt={`${spc.firstName} ${spc.lastName}`}
                    size="lg"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <h3 className="font-bold text-sm">
                        {spc.firstName} {spc.lastName}
                      </h3>
                      {spc.isVerified && <CheckCircle size={14} className="text-[#22c55e]" />}
                    </div>

                    <p className="text-xs text-[#a1a1aa] line-clamp-2 mb-2 leading-relaxed">
                      {spc.bio}
                    </p>

                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {spc.skills.slice(0, 3).map((skill) => (
                        <Badge key={skill} variant="default" size="sm">
                          {skill}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex items-center gap-4 text-xs text-[#71717a] flex-wrap">
                      <span className="flex items-center gap-1">
                        <Star size={12} className="fill-[#f59e0b] text-[#f59e0b]" />
                        {spc.rating.toFixed(1)} ({spc.totalReviews.toLocaleString("fa-IR")})
                      </span>
                      <span className="flex items-center gap-1">
                        <Briefcase size={12} />
                        {spc.completedJobs.toLocaleString("fa-IR")} کار
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin size={12} />
                        {spc.provinceName}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-2 shrink-0">
                    <FavoriteButton specialistId={spc.id} />
                    <Link
                      href={`/specialists/${spc.id}`}
                      className="p-2 rounded-xl text-[#52525b] hover:text-[#3b82f6] hover:bg-[#09090b] transition-colors"
                      aria-label="مشاهده پروفایل"
                    >
                      <ChevronLeft size={18} />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
