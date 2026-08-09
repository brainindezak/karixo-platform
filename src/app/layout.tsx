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
  openGraph: {
    title: "کاریکسو | Karixo - بازار آنلاین خدمات",
    description:
      "پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین. خدمات خود را با اطمینان به متخصصین بسپارید.",
    type: "website",
    locale: "fa_IR",
    siteName: "کاریکسو",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className="dark">
      <head>
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#09090b" />
      </head>
      <body className="min-h-screen bg-[#09090b] text-[#fafafa] antialiased font-sans">
        {children}
        <ToastContainer />
        <CommandPalette />
        <PremiumCursor />
        <BottomNav />
      </body>
    </html>
  );
}
