import type { Metadata } from "next";
import type { ReactNode } from "react";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: { absolute: "سوالات متداول کاریکسو" },
  description: "پاسخ به رایج‌ترین سوالات درباره کاریکسو — ثبت درخواست، پرداخت محافظت‌شده، کمیسیون ۱۰٪، بازگشت وجه و ثبت‌نام متخصص",
  alternates: { canonical: `${baseUrl}/faq` },
  openGraph: {
    title: "سوالات متداول کاریکسو",
    description: "همه چیز درباره نحوه کار کاریکسو، پرداخت محافظت‌شده و قرارداد شفاف",
    url: `${baseUrl}/faq`,
    type: "website",
  },
  robots: { index: true, follow: true },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "کاریکسو چیست؟",
      acceptedAnswer: {
        "@type": "Answer",
        text: "کاریکسو یک پلتفرم آنلاین است که مشتریان و متخصصین را در حوزه‌های مختلف خدمات به هم متصل می‌کند. با کاریکسو می‌توانید درخواست خدمات ثبت کنید و از بین پیشنهادات بهترین متخصصین انتخاب کنید.",
      },
    },
    {
      "@type": "Question",
      name: "چگونه می‌توانم درخواست ثبت کنم؟",
      acceptedAnswer: {
        "@type": "Answer",
        text: "بعد از ثبت‌نام، به داشبورد بروید و روی «درخواست جدید» کلیک کنید. نوع خدمات، توضیحات، بودجه و موقعیت خود را وارد کرده و ارسال کنید.",
      },
    },
    {
      "@type": "Question",
      name: "پرداخت چگونه انجام می‌شود؟",
      acceptedAnswer: {
        "@type": "Answer",
        text: "پرداخت در کاریکسو از درگاه معتبر ثبت می‌شود و روش آن بر اساس نوع خدمت و قرارداد تعیین می‌گردد. کاریکسو بانک یا نگهدارنده وجوه کاربران نیست؛ وضعیت پرداخت، کارمزد و تسویه حسابرسی می‌شود.",
      },
    },
    {
      "@type": "Question",
      name: "کمیسیون کاریکسو چقدر است؟",
      acceptedAnswer: {
        "@type": "Answer",
        text: "کمیسیون کاریکسو به‌طور پیش‌فرض ۱۰٪ از مبلغ تراکنش است که از سهم متخصص کسر می‌شود.",
      },
    },
    {
      "@type": "Question",
      name: "اگر از خدمات راضی نباشم چه؟",
      acceptedAnswer: {
        "@type": "Answer",
        text: "در صورت نارضایتی می‌توانید اختلاف یا درخواست بازگشت وجه ثبت کنید. بررسی طبق سیاست قرارداد انجام می‌شود و نتیجه از پیش تضمین نمی‌گردد.",
      },
    },
  ],
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
    { "@type": "ListItem", position: 2, name: "سوالات متداول", item: `${baseUrl}/faq` },
  ],
};

export default function FaqLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {children}
    </>
  );
}
