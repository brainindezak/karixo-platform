import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PremiumCursor } from "@/components/ui/PremiumCursor";
import { ToastContainer } from "@/components/ui/Toast";
import { CommandPalette } from "@/components/command/CommandPalette";
import { BottomNav } from "@/components/layout/BottomNav";
import { KarixoAssistantWidget } from "@/components/agent/KarixoAssistantWidget";
import { PWAInstallPrompt } from "@/components/pwa/PWAInstallPrompt";
import { CookieConsent } from "@/components/ui/CookieConsent";
import { CATEGORIES } from "@/db/taxonomy";
import { Providers } from "./providers";
import "./globals.css";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#09090b",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: "کاریکسو | بازار آنلاین خدمات در ایران",
    template: "%s | کاریکسو",
  },
  description:
    "کاریکسو - پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین در سراسر ایران. خدمات تاسیسات، نظافت، ساختمان، دیجیتال، خودرو و صدها خدمت دیگر با پرداخت محافظت‌شده و متخصصین احراز هویت شده.",
  applicationName: "کاریکسو",
  referrer: "origin-when-cross-origin",
  keywords: [
    "کاریکسو",
    "بازار خدمات",
    "متخصص",
    "خدمات منزل",
    "تاسیسات",
    "نظافت",
    "تعمیرات",
    "Karixo",
  ],
  authors: [{ name: "Karixo", url: baseUrl }],
  creator: "Karixo",
  publisher: "Karixo",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: "/",
    // KARIXO is fa-IR only today. Declare the canonical and an explicit
    // x-default so search engines don't infer a multilingual site from
    // the URL structure. Add a `languages: { "en-IR": ... }` entry here
    // when the English landing page ships.
    languages: {
      "x-default": baseUrl,
      "fa-IR": baseUrl,
    },
  },
  icons: {
    icon: [
      { url: "/brand/logo/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/brand/logo/favicon-16x16.png", type: "image/png", sizes: "16x16" },
    ],
    apple: [
      { url: "/brand/logo/apple-touch-icon-180x180.png", type: "image/png", sizes: "180x180" },
    ],
    shortcut: ["/brand/logo/favicon-32x32.png"],
  },
  openGraph: {
    title: "کاریکسو | بازار آنلاین خدمات در ایران",
    description:
      "پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین. خدمات مورد نیاز خود را با قرارداد شفاف و پرداخت قابل پیگیری دریافت کنید.",
    type: "website",
    locale: "fa_IR",
    url: baseUrl,
    siteName: "کاریکسو",
    images: [
      {
        url: "/brand/logo/icon-512x512.png",
        width: 512,
        height: 512,
        alt: "لوگوی کاریکسو - بازار آنلاین خدمات",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "کاریکسو | بازار آنلاین خدمات",
    description: "خدمات مورد نیاز خود را با اطمینان به متخصصین احراز شده کاریکسو بسپارید.",
    images: ["/brand/logo/icon-512x512.png"],
    site: "@karixo_ir",
    creator: "@karixo_ir",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  manifest: "/manifest.webmanifest",
  category: "business",
  // Google Search Console ownership verification. Set
  // NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION to the token from
  // Search Console → Settings → Ownership verification → HTML tag.
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

// Brand knowledge topics — the real top-level service categories KARIXO covers.
// Derived from the canonical taxonomy so the entity's "knowsAbout" stays true.
const brandKnowsAbout = CATEGORIES.map((c) => c.name);

// Optional real social/profile links. Populated ONLY from env so we never
// fabricate sameAs URLs (comma-separated list in NEXT_PUBLIC_BRAND_SAMEAS).
const brandSameAs = (process.env.NEXT_PUBLIC_BRAND_SAMEAS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// Organization + WebSite JSON-LD — real, verifiable, no fake data. Enriched for
// entity/brand SEO so «کاریکسو / KARIXO» is understood as a named entity.
const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${baseUrl}/#organization`,
  name: "کاریکسو",
  alternateName: ["Karixo", "کاریکسو", "karixo.ir"],
  legalName: "کاریکسو",
  slogan: "بازار آنلاین خدمات در ایران",
  url: baseUrl,
  logo: `${baseUrl}/brand/logo/icon-512x512.png`,
  image: `${baseUrl}/brand/logo/icon-512x512.png`,
  description: "بازار آنلاین خدمات — ارتباط امن مشتریان و متخصصین در ایران",
  foundingDate: "2024",
  areaServed: { "@type": "Country", name: "Iran" },
  knowsAbout: brandKnowsAbout,
  knowsLanguage: ["fa", "fa-IR"],
  ...(brandSameAs.length > 0 ? { sameAs: brandSameAs } : {}),
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer support",
    email: "support@karixo.ir",
    availableLanguage: ["fa"],
    areaServed: "IR",
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${baseUrl}/#website`,
  name: "کاریکسو",
  alternateName: ["Karixo", "karixo.ir"],
  url: baseUrl,
  description: "بازار آنلاین خدمات در ایران — تاسیسات، نظافت، ساختمان، دیجیتال، خودرو",
  inLanguage: "fa-IR",
  isFamilyFriendly: true,
  publisher: { "@id": `${baseUrl}/#organization` },
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${baseUrl}/explore?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className="dark">
      <head>
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#09090b" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
      </head>
      <body className="min-h-screen bg-bg text-text antialiased font-sans">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:right-3 focus:z-[200] focus:rounded-xl focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white"
        >
          پرش به محتوای اصلی
        </a>
        {/* In-flow at the very top so `position: sticky` works and the banner
            pushes content down instead of covering it. */}
        <PWAInstallPrompt />
        <Providers>
          {children}
          <BottomNav />
        </Providers>
        <KarixoAssistantWidget />
        <ToastContainer />
        <CommandPalette />
        <PremiumCursor />
        <CookieConsent />
      </body>
    </html>
  );
}
