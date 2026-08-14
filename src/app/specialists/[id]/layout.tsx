import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getSpecialistById, querySpecialists } from "@/db/specialists";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const specialist = getSpecialistById(id) || querySpecialists({ search: id }).find((s) => s.id === id);

  if (!specialist) {
    return {
      title: "متخصص یافت نشد | کاریکسو",
      robots: { index: false, follow: false },
    };
  }

  const title = `${specialist.fullName} | ${specialist.skills.slice(0, 2).join("، ")} در ${specialist.cityName} | کاریکسو`;
  const description = `${specialist.bio.slice(0, 150)} — امتیاز ${specialist.rating} از ${specialist.totalReviews} نظر، ${specialist.completedJobs} پروژه موفق، ${specialist.experienceYears} سال تجربه در ${specialist.provinceName}، ${specialist.cityName}`;

  const url = `${baseUrl}/specialists/${specialist.id}`;

  return {
    title,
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
    robots: { index: true, follow: true },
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
  const specialist = getSpecialistById(id);

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "متخصصین", item: `${baseUrl}/specialists` },
      { "@type": "ListItem", position: 3, name: specialist?.fullName || "پروفایل متخصص", item: `${baseUrl}/specialists/${id}` },
    ],
  };

  const personJsonLd = specialist
    ? {
        "@context": "https://schema.org",
        "@type": "Person",
        name: specialist.fullName,
        description: specialist.bio,
        jobTitle: specialist.skills[0] || "متخصص",
        address: {
          "@type": "PostalAddress",
          addressLocality: specialist.cityName,
          addressRegion: specialist.provinceName,
          addressCountry: "IR",
        },
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: specialist.rating,
          reviewCount: specialist.totalReviews,
          bestRating: 5,
          worstRating: 1,
        },
      }
    : null;

  const professionalServiceJsonLd = specialist
    ? {
        "@context": "https://schema.org",
        "@type": "ProfessionalService",
        name: `${specialist.fullName} — ${specialist.skills[0] || "متخصص"}`,
        description: specialist.bio,
        provider: {
          "@type": "Person",
          name: specialist.fullName,
        },
        areaServed: {
          "@type": "City",
          name: specialist.cityName,
          containedInPlace: { "@type": "State", name: specialist.provinceName },
        },
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: specialist.rating,
          reviewCount: specialist.totalReviews,
        },
        url: `${baseUrl}/specialists/${specialist.id}`,
      }
    : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {personJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd) }} />
      )}
      {professionalServiceJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(professionalServiceJsonLd) }} />
      )}
      {children}
    </>
  );
}

export async function generateStaticParams() {
  const all = querySpecialists({ verifiedOnly: true, activeOnly: true });
  return all.slice(0, 20).map((s) => ({ id: s.id }));
}
