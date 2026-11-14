import type { Metadata } from "next";
import type { ReactNode } from "react";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: { absolute: "بازار خدمات کاریکسو | درخواست‌ها و متخصصان احراز هویت‌شده" },
  description:
    "در بازار خدمات کاریکسو درخواست‌های فعال و پروفایل‌های احراز هویت‌شده را جستجو کنید. فیلتر بر اساس استان، شهر، دسته‌بندی و بودجه.",
  alternates: {
    canonical: `${baseUrl}/explore`,
  },
  openGraph: {
    title: "بازار خدمات کاریکسو — درخواست‌ها و متخصصین",
    description: "بازار خدمات کاریکسو — جستجوی درخواست‌های فعال و پروفایل‌های احراز هویت‌شده",
    url: `${baseUrl}/explore`,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "بازار خدمات کاریکسو",
    description: "کشف درخواست‌ها و متخصصین در بازار خدمات کاریکسو",
  },
  robots: {
    index: true,
    follow: true,
  },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
    { "@type": "ListItem", position: 2, name: "بازار خدمات", item: `${baseUrl}/explore` },
  ],
};

const collectionJsonLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "بازار خدمات کاریکسو",
  description: "بازار خدمات — درخواست‌های فعال و پروفایل‌های احراز هویت‌شده",
  url: `${baseUrl}/explore`,
  isPartOf: {
    "@type": "WebSite",
    name: "کاریکسو",
    url: baseUrl,
  },
};

export default function ExploreLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }} />
      {children}
    </>
  );
}
