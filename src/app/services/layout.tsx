import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CATEGORIES, TAXONOMY_STATS } from "@/db/taxonomy";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

// /services is a client component (interactive directory) and cannot export
// metadata itself — this layout gives it its OWN canonical + title so it is no
// longer deduplicated into the homepage.
export const metadata: Metadata = {
  title: { absolute: "دایرکتوری خدمات کاریکسو | همه دسته‌بندی‌ها و تخصص‌ها" },
  description: `مرور کامل خدمات کاریکسو — ${TAXONOMY_STATS.categories} دسته‌بندی و ${TAXONOMY_STATS.specialties} تخصص قابل سفارش با پرداخت امن و متخصصان تأیید‌شده در سراسر ایران. خدمت مورد نیاز خود را پیدا کنید و مستقیم سفارش دهید.`,
  alternates: { canonical: `${baseUrl}/services` },
  openGraph: {
    title: "دایرکتوری خدمات کاریکسو",
    description: "مرور همه دسته‌بندی‌ها و تخصص‌های قابل سفارش در کاریکسو",
    url: `${baseUrl}/services`,
    type: "website",
    siteName: "کاریکسو",
    locale: "fa_IR",
  },
  robots: { index: true, follow: true },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
    { "@type": "ListItem", position: 2, name: "خدمات", item: `${baseUrl}/services` },
  ],
};

const categoriesJsonLd = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "دسته‌بندی‌های خدمات کاریکسو",
  itemListElement: CATEGORIES.map((cat, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: cat.name,
    url: `${baseUrl}/services/${cat.slug}`,
  })),
};

export default function ServicesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(categoriesJsonLd) }} />
      {children}
    </>
  );
}
