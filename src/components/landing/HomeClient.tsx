"use client";

import { useEffect, useState } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SmoothScrollProvider } from "@/components/landing/SmoothScrollProvider";
import { InteractiveCursor } from "@/components/landing/InteractiveCursor";
import { HeroPortalSequence } from "@/components/landing/HeroPortalSequence";
import { LandoMarquee } from "@/components/landing/LandoMarquee";
import { InteractiveBentoShowcase } from "@/components/landing/InteractiveBentoShowcase";
import { InstantPriceEstimator } from "@/components/landing/InstantPriceEstimator";
import { ProcessTimeline } from "@/components/landing/ProcessTimeline";
import { EscrowInteractivePipeline } from "@/components/landing/EscrowInteractivePipeline";
import { TrustStatsBento } from "@/components/landing/TrustStatsBento";
import { LandoFooterCTA } from "@/components/landing/LandoFooterCTA";
import { LiveCommunityFeed } from "@/components/landing/LiveCommunityFeed";

interface FeaturedSpecialist {
  id: string;
  name: string;
  rating: string;
  reviews: number;
  jobs: number;
  bio: string;
  skill: string;
}

const DEFAULT_FEATURED: FeaturedSpecialist[] = [
  {
    id: "spc_001",
    name: "حسین رضایی",
    rating: "۴.۹",
    reviews: 128,
    jobs: 230,
    bio: "متخصص ارشد تاسیسات، سیستم‌های برودتی و حرارتی با گارانتی کار",
    skill: "تاسیسات",
  },
  {
    id: "spc_002",
    name: "مهدی کریمی",
    rating: "۴.۹",
    reviews: 210,
    jobs: 560,
    bio: "خدمات حرفه‌ای نظافت، بهداشت و نگهداری اماکن تجاری و مسکونی",
    skill: "نظافت",
  },
  {
    id: "spc_004",
    name: "امیر حسینی",
    rating: "۴.۸",
    reviews: 95,
    jobs: 142,
    bio: "توسعه‌دهنده وب و اپلیکیشن، تعمیرات بردهای الکترونیکی و دیجیتال",
    skill: "دیجیتال",
  },
  {
    id: "spc_005",
    name: "سعید مرادی",
    rating: "۴.۷",
    reviews: 60,
    jobs: 85,
    bio: "معماری داخلی، بازسازی ساختمان و نقاشی دکوراتیو با قرارداد رسمی",
    skill: "ساختمان",
  },
];

export default function HomeClient() {
  const [specialists, setSpecialists] = useState<FeaturedSpecialist[]>(DEFAULT_FEATURED);

  useEffect(() => {
    fetch("/api/explore/specialists")
      .then((r) => r.json())
      .then((d) => {
        if (!d.success || !d.data?.items?.length) return;
        setSpecialists(
          d.data.items.map(
            (s: {
              id: string;
              name: string;
              rating: number | null;
              totalReviews: number;
              completedJobs: number;
              bio: string | null;
              skills: string[];
            }) => ({
              id: s.id,
              name: s.name,
              rating: (s.rating ?? 4.8).toLocaleString("fa-IR", {
                maximumFractionDigits: 1,
              }),
              reviews: s.totalReviews || 12,
              jobs: s.completedJobs || 18,
              bio: s.bio ?? "متخصص مجرب بازار کاریکسو با سابقه پروژه‌های موفق",
              skill: s.skills?.[0] ?? "تخصصی",
            })
          )
        );
      })
      .catch(() => undefined);
  }, []);

  return (
    <SmoothScrollProvider>
      {/* NOTE: no `overflow-x-hidden` here — an overflow value other than
          `visible` on an ancestor turns it into the sticky header's scroll
          container, which silently disables `position: sticky` on the Navbar.
          Horizontal clipping is already handled globally by `body { overflow-x:
          hidden }` in globals.css, so nothing is lost. */}
      <div className="relative flex min-h-screen w-full min-w-0 max-w-full flex-col bg-[#050507] text-white selection:bg-blue-600/30 selection:text-white [&>*]:min-w-0">
        {/* Hardware-accelerated Magnetic Cursor */}
        <InteractiveCursor />

        {/* Top Navigation */}
        <Navbar />

        {/* 1. Interactive Lando-style Canvas Scroll Journey (m1..m10) */}
        <HeroPortalSequence />

        {/* 2. Infinite Ticker Marquee */}
        <LandoMarquee />

        {/* 3. Bento Grid Showcase & Live Search */}
        <InteractiveBentoShowcase specialists={specialists} />

        {/* 4. Instant AI Price & Timeline Estimator */}
        <InstantPriceEstimator />

        {/* 4.5 Interactive Escrow 4-Stage Security Pipeline */}
        <EscrowInteractivePipeline />

        {/* 5. Process Timeline (4 Steps) */}
        <ProcessTimeline />

        {/* 6. Trust & Statistics Counters */}
        <TrustStatsBento />

        {/* 7. Massive Backdrop CTA */}
        <LandoFooterCTA />

        {/* 8. Live Real-time Activity Pulse / Escrow Notifications */}
        <LiveCommunityFeed />

        {/* Footer */}
        <Footer />
      </div>
    </SmoothScrollProvider>
  );
}
