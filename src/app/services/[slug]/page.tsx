import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { SEED_CATEGORIES } from "@/db/seed";

export async function generateStaticParams() {
  return SEED_CATEGORIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = SEED_CATEGORIES.find((c) => c.slug === slug);
  if (!category) return { title: "دسته یافت نشد | کاریکسو" };
  return {
    title: `${category.name} | خدمات کاریکسو`,
    description: `درخواست انواع خدمات ${category.name} از بهترین متخصصین در کاریکسو. پرداخت امن، متخصصین تایید شده و ضمانت کیفیت.`,
  };
}

export default async function ServiceCategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = SEED_CATEGORIES.find((c) => c.slug === slug);
  if (!category) notFound();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero */}
      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text mb-6">
            <ArrowRight size={16} />
            بازگشت به خانه
          </Link>
          <div className="flex items-center gap-4 mb-4">
            <span className="text-5xl">{category.icon}</span>
            <div>
              <h1 className="text-3xl font-black">{category.name}</h1>
              <p className="text-sm text-text-secondary mt-1">
                {category.services.length.toLocaleString("fa-IR")} خدمت در این دسته‌بندی
              </p>
            </div>
          </div>
          <p className="text-text-secondary max-w-2xl">
            بهترین متخصصین در حوزه {category.name} در کاریکسو در دسترس شما هستند.
            درخواست خود را ثبت کنید و از بین پیشنهادات متخصصین انتخاب کنید.
          </p>
        </div>
      </section>

      {/* Services */}
      <section className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12">
        <h2 className="text-xl font-bold mb-6">خدمات موجود</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {category.services.map((service) => (
            <Link
              key={service}
              href={`/client/create-request?category=${category.slug}&service=${encodeURIComponent(service)}`}
              className="bg-surface border border-border rounded-3xl p-5 hover:border-accent/40 hover:bg-[#1c1c1f] transition-all group"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">{category.icon}</span>
                <ChevronLeft size={16} className="text-text-muted group-hover:text-accent transition-colors" />
              </div>
              <h3 className="font-bold group-hover:text-accent transition-colors">{service}</h3>
              <p className="text-xs text-text-muted mt-2">
                درخواست از متخصصین محلی
              </p>
              <div className="mt-4 pt-4 border-t border-border flex items-center justify-between">
                <Badge variant="info" size="sm">پرداخت امن</Badge>
                <span className="text-xs text-success">✓ ضمانت کیفیت</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <Footer />
    </div>
  );
}
