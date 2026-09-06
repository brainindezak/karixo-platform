import type { Metadata } from "next";
import HomeClient from "@/components/landing/HomeClient";
import { CATEGORIES } from "@/db/taxonomy";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "کاریکسو | بازار آنلاین خدمات و ارتباط با متخصصین در ایران",
  description:
    "کاریکسو بازار آنلاین خدمات در ایران — سفارش خدمات ساختمانی، تاسیسات، نظافت، خودرو، دیجیتال، زیبایی، آموزش و حقوقی با قرارداد شفاف، پرداخت قابل پیگیری و متخصصان احراز هویت شده در ۳۱ استان کشور.",
  alternates: {
    canonical: `${baseUrl}/`,
  },
  openGraph: {
    title: "کاریکسو | بازار آنلاین خدمات و ارتباط با متخصصین در ایران",
    description:
      "سفارش آنلاین انواع خدمات تخصصی با پرداخت محافظت‌شده، پیگیری شفاف معامله و متخصصین تایید شده در سراسر ایران",
    url: `${baseUrl}/`,
    type: "website",
    siteName: "کاریکسو",
    locale: "fa_IR",
    images: [
      {
        url: "/brand/logo/icon-512x512.png",
        width: 512,
        height: 512,
        alt: "کاریکسو — بازار آنلاین خدمات",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "کاریکسو | هر کاری، متخصص خودش را دارد",
    description: "بازار آنلاین خدمات با پرداخت محافظت‌شده و قرارداد شفاف — کاریکسو",
    images: ["/brand/logo/icon-512x512.png"],
  },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    {
      "@type": "ListItem",
      position: 1,
      name: "خانه",
      item: `${baseUrl}/`,
    },
  ],
};

const categoriesJsonLd = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "دسته‌بندی‌های خدمات کاریکسو",
  description: `لیست ${CATEGORIES.length.toLocaleString("fa-IR")} دسته‌بندی جامع خدمات فعال در سراسر ایران`,
  itemListElement: CATEGORIES.map((cat, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: cat.name,
    url: `${baseUrl}/services/${cat.slug}`,
  })),
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(categoriesJsonLd) }}
      />
      <HomeClient />
    </>
  );
}
