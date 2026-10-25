"use client";

import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SmoothScrollProvider } from "@/components/landing/SmoothScrollProvider";
import { InteractiveCursor } from "@/components/landing/InteractiveCursor";
import { HeroIgloo } from "@/components/landing/HeroIgloo";
import { LandoMarquee } from "@/components/landing/LandoMarquee";
import { InteractiveBentoShowcase } from "@/components/landing/InteractiveBentoShowcase";
import { InstantPriceEstimator } from "@/components/landing/InstantPriceEstimator";
import { ProcessTimeline } from "@/components/landing/ProcessTimeline";
import { EscrowInteractivePipeline } from "@/components/landing/EscrowInteractivePipeline";
import { TrustStatsBento } from "@/components/landing/TrustStatsBento";
import { LandoFooterCTA } from "@/components/landing/LandoFooterCTA";
import { LiveCommunityFeed } from "@/components/landing/LiveCommunityFeed";


export default function HomeClient() {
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

        {/* 1. igloo.inc-style scroll-driven cinematic 3D fly-through hero */}
        <HeroIgloo />

        {/* 2. Infinite Ticker Marquee */}
        <LandoMarquee />

        {/* 3. Bento Grid Showcase & Live Search */}
        <InteractiveBentoShowcase />

        {/* 4. Instant AI Price & Timeline Estimator */}
        <InstantPriceEstimator />

        {/* 4.5 Interactive payment 4-stage pipeline */}
        <EscrowInteractivePipeline />

        {/* 5. Process Timeline (4 Steps) */}
        <ProcessTimeline />

        {/* 6. Trust & Statistics Counters */}
        <TrustStatsBento />

        {/* 7. Massive Backdrop CTA */}
        <LandoFooterCTA />

        {/* 8. Live Real-time Activity Pulse */}
        <LiveCommunityFeed />

        {/* Footer */}
        <Footer />
      </div>
    </SmoothScrollProvider>
  );
}
