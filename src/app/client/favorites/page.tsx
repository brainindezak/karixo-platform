"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { SpecialistCard } from "@/components/marketplace/SpecialistCard";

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
    <AppPage maxWidth="4xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/client/dashboard"
          backLabel="بازگشت به میز کار"
          title="متخصصان نشان‌شده"
        />

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : specialists.length === 0 ? (
          <div className="surface-card">
            <EmptyState
              icon={<Heart size={32} />}
              title="هنوز متخصصی ذخیره نکرده‌اید"
              description="متخصصین مورد نظر خود را نشان کنید تا برای سفارش‌های بعدی دسترسی سریع‌تری داشته باشید."
              action={
                <Link href="/specialists">
                  <Button size="sm">مشاهده فهرست متخصصان</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-text-muted">
              {specialists.length.toLocaleString("fa-IR")} متخصص منتخب در لیست شما
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {specialists.map((spc) => (
                <SpecialistCard
                  key={spc.id}
                  href={`/specialists/${spc.id}`}
                  name={`${spc.firstName} ${spc.lastName}`}
                  rating={spc.rating}
                  totalReviews={spc.totalReviews}
                  completedJobs={spc.completedJobs}
                  skills={spc.skills}
                  bio={spc.bio}
                  verified={spc.isVerified}
                  location={spc.provinceName}
                  action={<FavoriteButton specialistId={spc.id} />}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </AppPage>
  );
}
