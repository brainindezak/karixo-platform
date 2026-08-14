import type { Metadata } from "next";
import HomeClient from "@/components/landing/HomeClient";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "کاریکسو | هر کاری، متخصص خودش را دارد",
  description:
    "کاریکسو بازار آنلاین خدمات در ایران — از تاسیسات و نظافت تا خدمات دیجیتال و خودرو. متخصصین احراز هویت شده، پرداخت امن Escrow و تضمین بازگشت وجه.",
  alternates: {
    canonical: baseUrl,
  },
  openGraph: {
    title: "کاریکسو | هر کاری، متخصص خودش را دارد",
    description:
      "خدمات مورد نیاز خود را در کاریکسو پیدا کنید — ۱۰۰۰+ متخصص تایید شده، پرداخت امن، پشتیبانی واقعی",
    url: baseUrl,
    type: "website",
    images: [
      {
        url: "/brand/logo/icon-512x512.png",
        width: 512,
        height: 512,
        alt: "کاریکسو — بازار خدمات",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "کاریکسو | بازار آنلاین خدمات",
    description: "هر کاری، متخصص خودش را دارد — کاریکسو",
    images: ["/brand/logo/icon-512x512.png"],
  },
};

// Breadcrumb + WebSite already in root layout, but we add specific FAQ? No.
// Homepage specific JSON-LD: add SearchAction already in root, plus ItemList for categories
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

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <HomeClient />
    </>
  );
}
