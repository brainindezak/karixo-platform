import type { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "قوانین و مقررات | کاریکسو",
  description: "قوانین و مقررات استفاده از پلتفرم کاریکسو",
};

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <section className="border-b border-[#18181b] bg-gradient-to-b from-[#3b82f6]/5 to-transparent">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h1 className="text-3xl sm:text-4xl font-black mb-3">قوانین و مقررات</h1>
          <p className="text-[#a1a1aa]">آخرین به‌روزرسانی: بهار ۱۴۰۴</p>
        </div>
      </section>

      <section className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-12 space-y-6">
        {[
          {
            title: "۱. پذیرش قوانین",
            content: "با استفاده از پلتفرم کاریکسو، شما تمامی قوانین و مقررات مندرج در این صفحه را می‌پذیرید. در صورت عدم موافقت، لطفا از استفاده خدمات کاریکسو خودداری کنید.",
          },
          {
            title: "۲. حساب کاربری",
            content: "کاربر متعهد می‌شود اطلاعات صحیح و به‌روز ارائه دهد. مسئولیت حفاظت از اطلاعات حساب و رمز عبور بر عهده خود کاربر است. هرگونه فعالیت مشکوک باید فورا به پشتیبانی گزارش شود.",
          },
          {
            title: "۳. پرداخت و کمیسیون",
            content: "تمامی پرداخت‌ها از طریق درگاه امن کاریکسو انجام می‌شود. مبلغ در صندوق امانت نگهداری شده و پس از تایید تکمیل خدمات، به متخصص پرداخت می‌گردد. کمیسیون کاریکسو به‌طور پیش‌فرض ۱۰٪ است که قابل تغییر توسط مدیریت است.",
          },
          {
            title: "۴. تعهدات متخصصین",
            content: "متخصصین موظف به احراز هویت، ارائه خدمات باکیفیت، رعایت زمان‌بندی و برخورد محترمانه با مشتریان هستند. عدم رعایت این موارد ممکن است منجر به تعلیق حساب شود.",
          },
          {
            title: "۵. تعهدات مشتریان",
            content: "مشتریان موظف به ارائه اطلاعات صحیح در درخواست، پرداخت به‌موقع، همکاری با متخصص و ثبت نظر واقعی پس از دریافت خدمات هستند.",
          },
          {
            title: "۶. مالکیت اطلاعات",
            content: "کاریکسو به حریم خصوصی کاربران احترام می‌گذارد. اطلاعات شخصی کاربران بدون رضایت آنها به اشخاص ثالث ارائه نمی‌شود.",
          },
          {
            title: "۷. اختلافات",
            content: "در صورت بروز اختلاف بین مشتری و متخصص، تیم داوری کاریکسو مسئول بررسی و حل اختلاف است. تصمیم نهایی تیم داوری برای طرفین لازم‌الاجرا است.",
          },
          {
            title: "۸. بازگشت وجه",
            content: "در صورت عدم ارائه خدمات، ارائه ناقص یا با کیفیت پایین، مشتری می‌تواند درخواست بازگشت وجه دهد. تیم پشتیبانی موضوع را بررسی و در صورت تایید، مبلغ عودت داده می‌شود.",
          },
          {
            title: "۹. تغییرات",
            content: "کاریکسو حق تغییر این قوانین را در هر زمان محفوظ می‌دارد. کاربران از طریق اعلان‌ها از تغییرات مطلع خواهند شد.",
          },
        ].map((section, i) => (
          <div key={i} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <h2 className="font-bold text-lg mb-3">{section.title}</h2>
            <p className="text-sm text-[#a1a1aa] leading-relaxed">{section.content}</p>
          </div>
        ))}
      </section>

      <Footer />
    </div>
  );
}
