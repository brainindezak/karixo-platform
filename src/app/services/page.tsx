import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SEED_CATEGORIES } from "@/db/seed";

export const metadata: Metadata = {
  title: "همه خدمات | کاریکسو",
  description: "لیست کامل خدمات کاریکسو در دسته‌بندی‌های مختلف. از تعمیرات ساختمان تا خدمات دیجیتال.",
};

export default function ServicesListPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <section className="border-b border-[#18181b] bg-gradient-to-b from-[#3b82f6]/5 to-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <h1 className="text-3xl font-black mb-3">همه خدمات کاریکسو</h1>
          <p className="text-[#a1a1aa]">
            {SEED_CATEGORIES.reduce((sum, c) => sum + c.services.length, 0).toLocaleString("fa-IR")} خدمت در{" "}
            {SEED_CATEGORIES.length.toLocaleString("fa-IR")} دسته‌بندی
          </p>
        </div>
      </section>

      <section className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12 space-y-8">
        {SEED_CATEGORIES.map((cat) => (
          <div key={cat.slug} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{cat.icon}</span>
                <div>
                  <h2 className="font-bold text-lg">{cat.name}</h2>
                  <p className="text-xs text-[#71717a]">{cat.services.length} خدمت</p>
                </div>
              </div>
              <Link
                href={`/services/${cat.slug}` as any}
                className="text-sm text-[#3b82f6] hover:underline flex items-center gap-1"
              >
                مشاهده کامل
                <ChevronLeft size={14} />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {cat.services.map((service) => (
                <Link
                  key={service}
                  href={`/client/create-request?category=${cat.slug}&service=${encodeURIComponent(service)}`}
                  className="px-3 py-2 bg-[#09090b] border border-[#27272a] rounded-xl text-xs hover:border-[#3b82f6]/40 hover:text-[#3b82f6] transition-all"
                >
                  {service}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>

      <Footer />
    </div>
  );
}
