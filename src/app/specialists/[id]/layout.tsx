import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  getSpecialistByIdDb,
  getSitemapSpecialists,
  isSpecialistIndexable,
  getRealReviewStats,
} from "@/services/search/specialistSearch";
import {
  specialistLd,
  breadcrumbLd,
  reviewListLd,
  bookableServiceListLd,
} from "@/services/seo/jsonLd";
import { getPublicSpecialistProfile } from "@/services/search/specialistProfileData";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const specialist = await getSpecialistByIdDb(id);

  if (!specialist) {
    return {
      title: { absolute: "متخصص یافت نشد | کاریکسو" },
      robots: { index: false, follow: false },
    };
  }

  const jobTitle = specialist.skills[0] || "متخصص";
  const locationPart = specialist.cityName ? ` در ${specialist.cityName}` : "";
  const title = `${specialist.fullName} | ${specialist.skills.slice(0, 2).join("، ")}${locationPart} | کاریکسو`;
  // Description does NOT assert a rating unless there are REAL review rows.
  const reviewStats = await getRealReviewStats(specialist.id);
  const bioPart = specialist.bio.slice(0, 150);
  const reviewPart =
    reviewStats.count > 0
      ? ` — امتیاز ${reviewStats.average} از ${reviewStats.count} نظر`
      : "";
  const description = `${bioPart}${reviewPart} — ${specialist.completedJobs} کار موفق، ${specialist.experienceYears} سال تجربه${
    specialist.provinceName ? ` در ${specialist.provinceName}` : ""
  }.`;

  const url = `${baseUrl}/specialists/${specialist.id}`;
  const index = isSpecialistIndexable(specialist);

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "profile",
      images: [{ url: "/brand/logo/icon-512x512.png", width: 512, height: 512, alt: specialist.fullName }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/brand/logo/icon-512x512.png"],
    },
    // GATE: index only publicly-eligible, sufficiently complete profiles.
    robots: index ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function SpecialistProfileLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const specialist = await getSpecialistByIdDb(id);

  const breadcrumbJsonLd = breadcrumbLd([
    { name: "خانه", url: `${baseUrl}/` },
    { name: "متخصصین", url: `${baseUrl}/specialists` },
    { name: specialist?.fullName || "پروفایل متخصص", url: `${baseUrl}/specialists/${id}` },
  ]);

  // Only emit Person/ProfessionalService for publicly-eligible profiles, and
  // NEVER attach AggregateRating unless there are genuine, visible reviews
  // (counted from the reviews TABLE, not the denormalized profile counter).
  const emitProfileLd = specialist && isSpecialistIndexable(specialist);
  const reviewStats = emitProfileLd ? await getRealReviewStats(specialist.id) : { count: 0, average: 0 };
  const profileLd = emitProfileLd
    ? specialistLd({
        name: specialist.fullName,
        url: `${baseUrl}/specialists/${specialist.id}`,
        bio: specialist.bio,
        jobTitle: specialist.skills[0] || "متخصص",
        cityName: specialist.cityName,
        provinceName: specialist.provinceName,
        includeRating: reviewStats.count > 0,
        rating: reviewStats.average,
        reviewCount: reviewStats.count,
      })
    : [];

  // Reviews + bookable services come from the same public-safe fetcher the
  // server page uses — same source of truth, same truthfulness gate.
  const fullProfile = emitProfileLd ? await getPublicSpecialistProfile(id) : null;
  const reviewLd =
    fullProfile && fullProfile.reviews.length > 0
      ? reviewListLd(fullProfile.reviews)
      : null;
  const bookableLd =
    fullProfile && fullProfile.bookableServices.length > 0
      ? bookableServiceListLd(
          fullProfile.bookableServices.map((s) => ({ name: s.name, slug: s.slug }))
        )
      : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {profileLd.map((ld, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }}
        />
      ))}
      {reviewLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(reviewLd) }} />
      )}
      {bookableLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(bookableLd) }} />
      )}
      {children}
    </>
  );
}

export async function generateStaticParams() {
  // DB-backed: pre-render the most recent verified + active profiles.
  try {
    const all = await getSitemapSpecialists({ limit: 20 });
    return all.map((s) => ({ id: s.id }));
  } catch {
    return [];
  }
}
