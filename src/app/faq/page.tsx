"use client";

import { useState } from "react";
import { ChevronDown, HelpCircle, Sparkles } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

const FAQ_ITEMS = [
  {
    q: "کاریکسو دقیقاً چگونه کار می‌کند؟",
    a: "کاریکسو یک پلتفرم دوطرفه هوشمند است: کارفرمایان نیاز خود را به رایگان ثبت می‌کنند، متخصصان احراز هویت شده قیمت و زمان پیشنهادی خود را ارسال می‌کنند، و پس از توافق، وجه پروژه در صندوق امانت کاریکسو تا زمان اتمام کار و رضایت کارفرما قفل و محفوظ می‌ماند.",
  },
  {
    q: "صندوق امانت مالی (Escrow) چگونه امنیت پرداخت را تضمین می‌کند؟",
    a: "هنگامی که شما متخصصی را انتخاب و وجه را پرداخت می‌کنید، پول مستقیماً به متخصص پرداخت نمی‌شود؛ بلکه نزد کاریکسو امانت می‌ماند. تنها پس از انجام کامل پروژه و تایید نهایی کیفیت توسط شما، وجه با متخصص تسویه خواهد شد.",
  },
  {
    q: "چگونه می‌توانم به عنوان متخصص در کاریکسو درآمد داشته باشم؟",
    a: "با ثبت‌نام در نقش متخصص و تکمیل مدارک هویتی، به فرصت‌های شغلی و درخواست‌های روزانه دسترسی پیدا می‌کنید. می‌توانید مستقیماً برای پروژه‌ها آفر ارسال کنید و درآمد خود را با تضمین پرداخت کاریکسو تسویه کنید.",
  },
  {
    q: "اطلاعات تماس متخصص چه زمانی قابل مشاهده است؟",
    a: "برای حفظ سلامت ارتباطات، امنیت مالی و تضمین بیمه کیفی کاریکسو، اطلاعات تماس پس از پذیرش رسمی پیشنهاد در پلتفرم به طرفین نمایش داده می‌شود.",
  },
  {
    q: "کمیسیون کاریکسو چقدر است؟",
    a: "ثبت درخواست برای کارفرمایان کاملاً رایگان است. سهم کاریکسو به طور پیش‌فرض ۱۰٪ از مبلغ پروژه است که از سهم متخصص کسر می‌شود و صرف تامین زیرساخت‌های امانت مالی، بیمه و پشتیبانی اختصاصی می‌گردد.",
  },
  {
    q: "در صورت بروز اختلاف یا عدم تطابق با سفارش چه می‌شود؟",
    a: "تیم داوری و حل اختلاف کاریکسو به سرعت مدارک و چت‌های طرفین را بررسی می‌کند. در صورت عدم انجام تعهد از سوی متخصص، کل وجه مسدود شده در صندوق امانت به کارفرما مسترد خواهد شد.",
  },
];

export default function FAQPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white">
      <Navbar />

      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 to-transparent py-16 text-center overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-3xl mx-auto px-4 sm:px-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-mono text-blue-400 mb-4">
            <HelpCircle size={14} />
            <span>HELP & FAQ // راهنما و سوالات متداول</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black mb-3 tracking-tight">
            پرسش‌های متداول کاربران
          </h1>
          <p className="text-sm sm:text-base text-zinc-400">
            پاسخ به متداول‌ترین سوالات درباره نحوه کار، امانت مالی و همکاری در کاریکسو
          </p>
        </div>
      </section>

      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-12 space-y-3">
        {FAQ_ITEMS.map((item, i) => (
          <div
            key={i}
            className={`bg-zinc-900/60 border rounded-2xl overflow-hidden transition-all duration-200 ${
              openIndex === i ? "border-blue-500/40 bg-zinc-900/90" : "border-zinc-800/80 hover:border-zinc-700"
            }`}
          >
            <button
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
              className="w-full flex items-center justify-between p-5 text-right transition-colors"
            >
              <span className="font-bold text-sm sm:text-base text-white">{item.q}</span>
              <ChevronDown
                size={18}
                className={`text-zinc-400 transition-transform duration-300 shrink-0 ${
                  openIndex === i ? "rotate-180 text-blue-400" : ""
                }`}
              />
            </button>
            {openIndex === i && (
              <div className="px-5 pb-5 pt-0 text-xs sm:text-sm text-zinc-300 leading-relaxed animate-fade-in border-t border-zinc-800/60 mt-1 pt-3">
                {item.a}
              </div>
            )}
          </div>
        ))}
      </main>

      <Footer />
    </div>
  );
}
