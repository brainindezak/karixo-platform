"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Briefcase, CheckCircle, ChevronLeft, Heart, MapPin, Star, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { playClickTick } from "@/core/sound/soundEngine";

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

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [favRes, spcRes] = await Promise.all([
          fetch("/api/favorites").then((r) => r.json()),
          fetch("/api/specialists").then((r) => r.json()),
        ]);
        if (!active) return;
        if (favRes.success && spcRes.success) {
          const ids: string[] = favRes.data.specialistIds;
          const items = Array.isArray(spcRes.data) ? spcRes.data : spcRes.data?.items || [];
          setSpecialists((items as Specialist[]).filter((s) => ids.includes(s.id)));
        }
      } catch {
        if (active) setSpecialists([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            href="/client/dashboard"
            className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Heart size={16} className="text-amber-400 fill-amber-400" />
            <span>متخصصان نشان‌شده و منتخب شما</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full space-y-4">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : specialists.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState
              icon={<Heart size={36} className="text-zinc-600" />}
              title="هنوز متخصصی ذخیره نکرده‌اید"
              description="متخصصین مورد نظر خود را نشان کنید تا برای سفارش‌های بعدی دسترسی سریع‌تری داشته باشید."
              action={
                <Link href="/specialists">
                  <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl mt-3">مشاهده فهرست متخصصان</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-zinc-400 mb-2">
              {specialists.length.toLocaleString("fa-IR")} متخصص منتخب در لیست شما
            </p>

            {specialists.map((spc) => (
              <div
                key={spc.id}
                className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 transition-all card-lift"
              >
                <div className="flex items-start gap-4">
                  <Avatar
                    src={spc.avatarUrl}
                    alt={`${spc.firstName} ${spc.lastName}`}
                    size="lg"
                    className="border-2 border-blue-500/30"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <h3 className="font-bold text-sm text-white">
                        {spc.firstName} {spc.lastName}
                      </h3>
                      {spc.isVerified && <CheckCircle size={13} className="text-emerald-400" />}
                    </div>

                    <p className="text-xs text-zinc-300 line-clamp-2 mb-2 leading-relaxed">
                      {spc.bio}
                    </p>

                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {spc.skills.slice(0, 3).map((skill) => (
                        <Badge key={skill} variant="info" size="sm">
                          {skill}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex items-center gap-4 text-xs text-zinc-400 flex-wrap">
                      <span className="flex items-center gap-1 text-amber-400 font-bold">
                        <Star size={11} className="fill-amber-400" />
                        {spc.rating?.toFixed(1) || "۵.۰"}
                      </span>
                      <span>{(spc.completedJobs ?? 0).toLocaleString("fa-IR")} پروژه موفق</span>
                      <span>{spc.provinceName}</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-2 shrink-0">
                    <FavoriteButton specialistId={spc.id} />
                    <Link
                      href={`/specialists/${spc.id}`}
                      onClick={playClickTick}
                      className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                      aria-label="مشاهده پروفایل"
                    >
                      <ChevronLeft size={16} />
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
