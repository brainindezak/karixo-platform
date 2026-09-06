import type { Metadata } from "next";
import type { ReactNode } from "react";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: { absolute: "تماس با کاریکسو" },
  description: "با تیم پشتیبانی کاریکسو تماس بگیرید — ایمیل support@karixo.ir، پشتیبانی شنبه تا پنجشنبه ۹ تا ۱۸.",
  alternates: { canonical: `${baseUrl}/contact` },
  openGraph: {
    title: "تماس با کاریکسو",
    description: "راه‌های ارتباطی با کاریکسو — پشتیبانی واقعی",
    url: `${baseUrl}/contact`,
    type: "website",
  },
  robots: { index: true, follow: true },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
    { "@type": "ListItem", position: 2, name: "تماس با ما", item: `${baseUrl}/contact` },
  ],
};

const contactPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  name: "تماس با کاریکسو",
  description: "تماس با پشتیبانی کاریکسو",
  url: `${baseUrl}/contact`,
  isPartOf: { "@type": "WebSite", name: "کاریکسو", url: baseUrl },
};

export default function ContactLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(contactPageJsonLd) }} />
      {children}
    </>
  );
}
