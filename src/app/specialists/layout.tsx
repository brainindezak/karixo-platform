import type { Metadata } from "next";
import type { ReactNode } from "react";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: { absolute: "متخصصین احراز هویت شده کاریکسو | جستجوی متخصص در ایران" },
  description:
    "متخصص مورد نیاز خود را در کاریکسو پیدا کنید — جستجو بر اساس مهارت، استان و شهر (۳۱ استان)، امتیاز، تجربه، قیمت و وضعیت تایید. پرداخت محافظت‌شده و قرارداد شفاف.",
  alternates: {
    canonical: `${baseUrl}/specialists`,
  },
  openGraph: {
    title: "متخصصین کاریکسو — احراز هویت شده",
    description: "جستجوی متخصص بر اساس مهارت، استان، امتیاز و تجربه در کاریکسو",
    url: `${baseUrl}/specialists`,
    type: "website",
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
    { "@type": "ListItem", position: 2, name: "متخصصین", item: `${baseUrl}/specialists` },
  ],
};

const collectionJsonLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "متخصصین کاریکسو",
  description: "لیست متخصصین احراز هویت شده در ۳۱ استان ایران — فیلتر بر اساس مهارت، امتیاز، تجربه و قیمت",
  url: `${baseUrl}/specialists`,
  isPartOf: { "@type": "WebSite", name: "کاریکسو", url: baseUrl },
};

export default function SpecialistsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }} />
      {children}
    </>
  );
}
