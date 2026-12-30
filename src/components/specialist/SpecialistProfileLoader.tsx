"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import SpecialistProfileInteractive, { type PublicSpecialistProfile, type PublicReview, type PublicPortfolioItem } from "./SpecialistProfileInteractive";

type ProfileResponse = Omit<PublicSpecialistProfile, "fullName"> & { name: string; reviews: PublicReview[]; portfolio: PublicPortfolioItem[] };

export default function SpecialistProfileLoader({ id, initialData }: { id: string; initialData?: ProfileResponse | null }) {
  const [profile, setProfile] = useState<ProfileResponse | null>(initialData ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // Server-rendered public profiles arrive with their data already in the
    // HTML — no client fetch needed (guests could not pass the API's
    // authenticated-client boundary anyway, so the fetch-first shell used
    // to be all a crawler ever saw).
    if (initialData) return;
    const controller = new AbortController();
    fetch(`/api/explore/specialists/${encodeURIComponent(id)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Profile unavailable");
        const payload = await res.json();
        if (!payload.success || !payload.data) throw new Error("Profile unavailable");
        setProfile(payload.data);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, initialData]);

  // SSR'd (public) profiles are reached from search/explore, not from the
  // authenticated directory — send guests back there instead of into the
  // client-only /specialists area.
  const backHref = initialData ? "/explore" : "/specialists";
  const backLabel = initialData ? "بازگشت به جستجوی متخصصان" : "بازگشت به فهرست متخصصان";

  return <div className="space-y-6">
    <PageHeader backHref={backHref} backLabel={backLabel} eyebrow="پروفایل تخصصی" title={profile?.name ?? "پروفایل متخصص"} />
    {profile ? <SpecialistProfileInteractive specialist={{ ...profile, fullName: profile.name, bookableServices: profile.bookableServices }} reviews={profile.reviews} portfolio={profile.portfolio} />
      : failed ? <p role="alert">نمایش این پروفایل در حال حاضر ممکن نیست.</p>
        : <><p role="status">در حال دریافت اطلاعات پروفایل…</p><noscript>برای مشاهدهٔ اطلاعات عمومی متخصص، جاوااسکریپت را فعال کنید.</noscript></>}
  </div>;
}
