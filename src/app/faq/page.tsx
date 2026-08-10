"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

const FAQ_ITEMS = [
  {
    q: "کاریکسو چیست؟",
    a: "کاریکسو یک پلتفرم آنلاین است که مشتریان و متخصصین را در حوزه‌های مختلف خدمات به هم متصل می‌کند. با کاریکسو می‌توانید درخواست خدمات ثبت کنید و از بین پیشنهادات بهترین متخصصین انتخاب کنید.",
  },
  {
    q: "چگونه می‌توانم درخواست ثبت کنم؟",
    a: "بعد از ثبت‌نام، به داشبورد بروید و روی «درخواست جدید» کلیک کنید. نوع خدمات، توضیحات، بودجه و موقعیت خود را وارد کرده و ارسال کنید. متخصصین در کمترین زمان به شما پیشنهاد ارائه می‌دهند.",
  },
  {
    q: "پرداخت چگونه انجام می‌شود؟",
    a: "پرداخت در کاریکسو از طریق صندوق امانت انجام می‌شود. مبلغ در حساب امن کاریکسو نگهداری می‌شود و تنها پس از تایید تکمیل خدمات به متخصص پرداخت می‌گردد. این روش امنیت شما را تضمین می‌کند.",
  },
  {
    q: "اطلاعات تماس متخصص کی نمایش داده می‌شود؟",
    a: "برای حفظ امنیت و جلوگیری از سوءاستفاده، اطلاعات تماس متخصص پس از پذیرش پیشنهاد و انجام پرداخت برای شما نمایش داده می‌شود.",
  },
  {
    q: "کمیسیون کاریکسو چقدر است؟",
    a: "کمیسیون کاریکسو به‌طور پیش‌فرض ۱۰٪ از مبلغ تراکنش است که از سهم متخصص کسر می‌شود. این کمیسیون بر اساس دسته‌بندی خدمات ممکن است متفاوت باشد.",
  },
  {
    q: "اگر از خدمات راضی نباشم چه؟",
    a: "در صورت نارضایتی می‌توانید در صفحه درخواست، درخواست ثبت شکایت دهید. تیم پشتیبانی کاریکسو موضوع را بررسی می‌کند و در صورت تایید، مبلغ به شما بازگردانده می‌شود.",
  },
  {
    q: "چگونه به عنوان متخصص ثبت‌نام کنم؟",
    a: "در صفحه ثبت‌نام، گزینه «متخصص» را انتخاب کرده و اطلاعات خود را وارد کنید. سپس با تکمیل احراز هویت (ارسال کارت ملی و عکس سلفی)، می‌توانید فعالیت خود را آغاز کنید.",
  },
  {
    q: "پرداخت به متخصصین چگونه انجام می‌شود؟",
    a: "پس از تکمیل خدمات و تایید مشتری، مبلغ (منهای کمیسیون) در بازه زمانی ۲۴ تا ۴۸ ساعت به حساب متخصص واریز می‌شود.",
  },
];

export default function FAQPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h1 className="text-3xl sm:text-4xl font-black mb-3">سوالات متداول</h1>
          <p className="text-text-secondary">پاسخ به رایج‌ترین سوالات درباره کاریکسو</p>
        </div>
      </section>

      <section className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-12 space-y-3">
        {FAQ_ITEMS.map((item, i) => (
          <div key={i} className="bg-surface border border-border rounded-2xl overflow-hidden">
            <button
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
              className="w-full flex items-center justify-between p-5 text-right hover:bg-[#1c1c1f] transition-colors"
            >
              <span className="font-bold text-sm sm:text-base">{item.q}</span>
              <ChevronDown
                size={18}
                className={`text-text-muted transition-transform shrink-0 ${openIndex === i ? "rotate-180" : ""}`}
              />
            </button>
            {openIndex === i && (
              <div className="px-5 pb-5 pt-0 text-sm text-text-secondary leading-relaxed animate-fade-in">
                {item.a}
              </div>
            )}
          </div>
        ))}
      </section>

      <Footer />
    </div>
  );
}
