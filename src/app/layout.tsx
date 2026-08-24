import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { ToastContainer } from "@/components/ui/Toast";
import { BottomNav } from "@/components/layout/BottomNav";
import { PWAInstallPrompt } from "@/components/pwa/PWAInstallPrompt";
import { CookieConsent } from "@/components/ui/CookieConsent";
import "./globals.css";

const PremiumCursor = dynamic(
  () => import("@/components/ui/PremiumCursor").then((m) => m.PremiumCursor),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import("@/components/command/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);
const KarixoAssistantWidget = dynamic(
  () => import("@/components/agent/KarixoAssistantWidget").then((m) => m.KarixoAssistantWidget),
  { ssr: false }
);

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
};

// Organization + WebSite JSON-LD — real, verifiable, no fake data
const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "کاریکسو",
  alternateName: "Karixo",
  url: baseUrl,
  logo: `${baseUrl}/brand/logo/icon-512x512.png`,
  description: "بازار آنلاین خدمات — ارتباط امن مشتریان و متخصصین در ایران",
  foundingDate: "2024",
  areaServed: { "@type": "Country", name: "Iran" },
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer support",
    availableLanguage: ["fa"],
    areaServed: "IR",
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "کاریکسو",
  alternateName: "Karixo",
  url: baseUrl,
  description: "بازار آنلاین خدمات در ایران — تاسیسات، نظافت، ساختمان، دیجیتال، خودرو",
  inLanguage: "fa-IR",
  isFamilyFriendly: true,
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
        {children}
        <KarixoAssistantWidget />
        <ToastContainer />
        <CommandPalette />
        <PremiumCursor />
        <BottomNav />
        <CookieConsent />
      </body>
    </html>
  );
}
