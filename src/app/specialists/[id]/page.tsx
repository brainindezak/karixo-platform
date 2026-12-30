import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AppPage } from "@/components/layout/AppPage";
import SpecialistProfileLoader from "@/components/specialist/SpecialistProfileLoader";
import { InviteSpecialistButton } from "@/components/specialists/InviteSpecialistButton";
import { loadPublicSpecialistProfile, type PublicSpecialistProfileData } from "@/services/search/specialistProfile";
import { JsonLd } from "@/components/seo/PageSeo";
import { specialistLd, breadcrumbLd, reviewListLd, bookableServiceListLd } from "@/services/seo/jsonLd";
import { siteOrigin } from "@/services/seo/site";

// Public specialist profile — server-rendered so crawlers (and guests) see
// the real profile HTML without JavaScript or an authenticated API call.
// Indexability follows the shared quality gate: complete, approved,
// available profiles are indexable and listed in the sitemap; public but
// thin profiles stay reachable with noindex,follow and never enter the
// sitemap. The loader below hydrates the same payload for interactivity.
export const dynamic = "force-dynamic";

const loadProfile = cache(async (id: string) => loadPublicSpecialistProfile(id));

function profileTitle(p: PublicSpecialistProfileData): string {
  const specialty = p.skills[0];
  return specialty ? `${p.name} — ${specialty} | کاریکسو` : `${p.name} | کاریکسو`;
}

function profileDescription(p: PublicSpecialistProfileData): string {
  const bio = (p.bio ?? "").replace(/\s+/g, " ").trim();
  if (bio.length >= 40) {
    return bio.length > 160 ? `${bio.slice(0, 159).trimEnd()}…` : bio;
  }
  const skills = p.skills.join("، ");
  return skills ? `متخصص کاریکسو در ${skills}` : "پروفایل متخصص در کاریکسو";
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const loaded = await loadProfile(id);
  if (!loaded) {
    return {
      title: { absolute: "متخصص یافت نشد | کاریکسو" },
      robots: { index: false, follow: false },
    };
  }
  const p = loaded.profile;
  const title = profileTitle(p);
  const description = profileDescription(p);
  if (!loaded.indexable) {
    return {
      title: { absolute: title },
      description,
      robots: { index: false, follow: true },
    };
  }
  const url = `${siteOrigin}/specialists/${id}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    },
    openGraph: {
      title,
      description,
      url,
      siteName: "کاریکسو",
      locale: "fa_IR",
      type: "profile",
      images: p.avatarUrl ? [{ url: p.avatarUrl, alt: p.name }] : undefined,
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: p.avatarUrl ? [p.avatarUrl] : undefined,
    },
  };
}

export default async function SpecialistProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadProfile(id);
  if (!loaded) notFound();
  const p = loaded.profile;
  const url = `${siteOrigin}/specialists/${id}`;
  return (
    <AppPage maxWidth="5xl" footer>
      {loaded.indexable && (
        <>
          {specialistLd({
            name: p.name,
            url,
            bio: p.bio ?? "",
            jobTitle: p.skills[0] ?? "متخصص",
            cityName: loaded.place.cityName,
            provinceName: loaded.place.provinceName,
            includeRating: p.totalReviews > 0,
            rating: p.rating ?? undefined,
            reviewCount: p.totalReviews,
          }).map((data, i) => (
            <JsonLd key={i} data={data} />
          ))}
          {p.reviews.length > 0 && <JsonLd data={reviewListLd(p.reviews)} />}
          {p.bookableServices.length > 0 && <JsonLd data={bookableServiceListLd(p.bookableServices)} />}
          <JsonLd
            data={breadcrumbLd([
              { name: "خانه", url: `${siteOrigin}/` },
              { name: "جستجوی متخصصان", url: `${siteOrigin}/explore` },
              { name: p.name, url },
            ])}
          />
        </>
      )}
      <nav aria-label="مسیر ناوبری" className="mb-4 text-sm text-text-secondary">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-accent">خانه</Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/explore" className="hover:text-accent">جستجوی متخصصان</Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-bold text-text">{p.name}</li>
        </ol>
      </nav>
      <SpecialistProfileLoader key={id} id={id} initialData={p} />
      <InviteSpecialistButton specialistId={id} />
    </AppPage>
  );
}
