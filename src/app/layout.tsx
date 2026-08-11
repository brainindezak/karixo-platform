import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PremiumCursor } from "@/components/ui/PremiumCursor";
import { ToastContainer } from "@/components/ui/Toast";
import { CommandPalette } from "@/components/command/CommandPalette";
import { BottomNav } from "@/components/layout/BottomNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "کاریکسو | Karixo - بازار آنلاین خدمات",

  description:
    "کاریکسو - پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین. خدمات مورد نیاز خود را جستجو کنید، درخواست ایجاد کنید و با بهترین متخصصین در ارتباط باشید.",

  icons: {
    icon: [
      {
        url: "/brand/logo/favicon-32x32.png",
        type: "image/png",
        sizes: "32x32",
      },
      {
        url: "/brand/logo/favicon-16x16.png",
        type: "image/png",
        sizes: "16x16",
      },
    ],

    apple: [
      {
        url: "/brand/logo/apple-touch-icon-180x180.png",
        type: "image/png",
        sizes: "180x180",
      },
    ],
  },

  openGraph: {
    title: "کاریکسو | Karixo - بازار آنلاین خدمات",

    description:
      "پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین. خدمات خود را با اطمینان به متخصصین بسپارید.",

    type: "website",

    locale: "fa_IR",

    siteName: "کاریکسو",

    images: [
      {
        url: "/brand/logo/icon-512x512.png",
        width: 512,
        height: 512,
        alt: "لوگوی کاریکسو",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",

    images: [
      "/brand/logo/icon-512x512.png",
    ],
  },

  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl" className="dark">
      <head>
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#09090b" />
      </head>

      <body className="min-h-screen bg-bg text-text antialiased font-sans">
        {children}

        <ToastContainer />

        <CommandPalette />

        <PremiumCursor />

        <BottomNav />
      </body>
    </html>
  );
}