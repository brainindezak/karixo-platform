import type { Metadata } from "next";
import HomeClient from "@/components/landing/HomeClient";
import { CATEGORIES } from "@/db/taxonomy";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "کاریکسو | بازار آنلاین خدمات و ارتباط با متخصصین در ایران",
  description:
    "کاریکسو بازار آنلاین خدمات — جستجوی خدمات تخصصی، بررسی پروفایل‌های احراز هویت‌شده و پیگیری شفاف وضعیت معامله.",
  alternates: {
    canonical: `${baseUrl}/`,
  },
  openGraph: {
    title: "کاریکسو | بازار آنلاین خدمات و ارتباط با متخصصین در ایران",
    description:
      "جستجوی خدمات تخصصی، بررسی پروفایل‌های احراز هویت‌شده و پیگیری شفاف وضعیت معامله",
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
    description: "بازار آنلاین خدمات با اطلاعات شفاف و متخصصان احراز هویت‌شده — کاریکسو",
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
  description: `دسته‌بندی‌های خدمات کاریکسو (${CATEGORIES.length.toLocaleString("fa-IR")} حوزه در فهرست خدمات)`,
  itemListElement: CATEGORIES.map((cat, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: cat.name,
    url: `${baseUrl}/services/${cat.slug}`,
  })),
};

export default function HomePage() {
  const featuredCategories = CATEGORIES.slice(0, 8).map((category) => ({
    slug: category.slug,
    name: category.name,
    icon: category.icon,
    subcategoryCount: category.subcategories.length,
  }));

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
      <HomeClient featuredCategories={featuredCategories} />
    </>
  );
}
