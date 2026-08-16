import type { Metadata } from "next";
import HomeClient from "@/components/landing/HomeClient";
import { CATEGORIES } from "@/db/taxonomy";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "کاریکسو | بازار آنلاین خدمات و ارتباط با متخصصین در ایران",
  description:
    "کاریکسو پلتفرم هوشمند خدمات در ایران — سفارش آنلاین خدمات ساختمانی، تاسیسات، نظافت، خودرو، دیجیتال، زیبایی، آموزش و حقوقی با ضمانت ۱۰۰٪ صندوق امانت مالی (Escrow) و متخصصان احراز هویت شده در ۳۱ استان کشور.",
  alternates: {
    canonical: baseUrl,
  },
  openGraph: {
    title: "کاریکسو | بازار آنلاین خدمات و ارتباط با متخصصین در ایران",
    description:
      "سفارش آنلاین انواع خدمات تخصصی با ضمانت ۱۰۰٪ بازگشت وجه در صندوق امانت و متخصصین تایید شده در سراسر ایران",
    url: baseUrl,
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
    description: "بازار آنلاین و امن خدمات با ضمانت امانت شاپرکی — کاریکسو",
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
      item: baseUrl,
    },
  ],
};

const categoriesJsonLd = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "دسته‌بندی‌های خدمات کاریکسو",
  description: "لیست ۲۵ دسته‌بندی جامع خدمات فعال در سراسر ایران",
  itemListElement: CATEGORIES.slice(0, 10).map((cat, index) => ({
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
