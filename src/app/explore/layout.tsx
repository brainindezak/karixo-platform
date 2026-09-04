import type { Metadata } from "next";
import type { ReactNode } from "react";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: { absolute: "بازار خدمات کاریکسو | درخواست‌ها و متخصصین برتر ایران" },
  description:
    "درخواست‌های واقعی مشتریان و متخصصین برتر را در بازار خدمات کاریکسو کشف کنید. فیلتر بر اساس استان، شهر، دسته‌بندی، بودجه و امتیاز.",
  alternates: {
    canonical: `${baseUrl}/explore`,
  },
  openGraph: {
    title: "بازار خدمات کاریکسو — درخواست‌ها و متخصصین",
    description: "بازار خدمات کاریکسو — جدیدترین درخواست‌های مشتریان و متخصصین برتر در ۳۱ استان ایران",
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
  description: "بازار خدمات — درخواست‌های واقعی مشتریان و متخصصین برتر در ۳۱ استان",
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
