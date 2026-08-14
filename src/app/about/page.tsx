import type { Metadata } from "next";
import { ShieldCheck, Users, Star, TrendingUp } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "درباره ما | کاریکسو",
  description: "درباره کاریکسو، پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین در ایران — پرداخت امن Escrow، متخصصین احراز هویت شده، ۳۱ استان.",
  alternates: { canonical: `${baseUrl}/about` },
  openGraph: {
    title: "درباره کاریکسو",
    description: "کاریکسو — بازار آنلاین خدمات با پرداخت امن و متخصصین تایید شده",
    url: `${baseUrl}/about`,
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function AboutPage() {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "درباره ما", item: `${baseUrl}/about` },
    ],
  };

  return (
    <div className="min-h-screen flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <Navbar />

      <section className="relative overflow-hidden border-b border-surface">
        <div className="absolute inset-0 bg-gradient-to-b from-accent/10 to-transparent" />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center relative">
          <div className="text-6xl mb-6">✦</div>
          <h1 className="text-4xl sm:text-5xl font-black mb-6">درباره کاریکسو</h1>
          <p className="text-lg text-text-secondary leading-relaxed">
            کاریکسو یک پلتفرم حرفه‌ای ارتباط بین مشتریان و متخصصین است که با هدف
            ساده‌سازی و امن‌سازی فرآیند دریافت خدمات در ایران ایجاد شده است.
          </p>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-16">
          {[
            { icon: <Users size={32} />, value: "۱۰۰۰+", label: "متخصص فعال" },
            { icon: <ShieldCheck size={32} />, value: "۱۰۰٪", label: "احراز هویت" },
            { icon: <Star size={32} />, value: "۴.۸", label: "رضایت مشتریان" },
            { icon: <TrendingUp size={32} />, value: "۵۰۰۰+", label: "خدمات موفق" },
          ].map((s, i) => (
            <div key={i} className="text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-accent/10 flex items-center justify-center text-accent mb-3">
                {s.icon}
              </div>
              <div className="text-2xl font-black">{s.value}</div>
              <div className="text-xs text-text-muted mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="prose prose-invert max-w-none space-y-8">
          <div className="bg-surface border border-border rounded-3xl p-8">
            <h2 className="text-xl font-bold mb-4">ماموریت ما</h2>
            <p className="text-text-secondary leading-relaxed">
              ما در کاریکسو معتقدیم که دسترسی به خدمات باکیفیت باید ساده، امن و شفاف باشد.
              با ایجاد ارتباط مستقیم بین مشتریان و متخصصین، به کاهش زمان و هزینه دستیابی
              به خدمات مورد نیاز کمک می‌کنیم و در عین حال به متخصصین امکان می‌دهیم که
              کسب‌وکار خود را گسترش دهند.
            </p>
          </div>

          <div className="bg-surface border border-border rounded-3xl p-8">
            <h2 className="text-xl font-bold mb-4">چرا کاریکسو؟</h2>
            <ul className="space-y-3 text-text-secondary">
              <li className="flex items-start gap-3">
                <span className="text-success mt-0.5">✓</span>
                <span><strong className="text-text">پرداخت امن:</strong> مبلغ در صندوق امانت تا پایان کار حفظ می‌شود</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-success mt-0.5">✓</span>
                <span><strong className="text-text">متخصصین تایید شده:</strong> تمامی متخصصین احراز هویت شده‌اند</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-success mt-0.5">✓</span>
                <span><strong className="text-text">شفافیت کامل:</strong> امتیاز و نظرات واقعی کاربران قابل مشاهده است</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-success mt-0.5">✓</span>
                <span><strong className="text-text">پشتیبانی ۲۴ ساعته:</strong> در تمام مراحل کنار شما هستیم</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-success mt-0.5">✓</span>
                <span><strong className="text-text">تضمین کیفیت:</strong> در صورت نارضایتی امکان بازگشت وجه</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
