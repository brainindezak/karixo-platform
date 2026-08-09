import Link from "next/link";
import { toPersianNumber } from "@/core/utils/validation";

const currentJalaliYear = (() => {
  if (typeof window !== "undefined") {
    try {
      const f = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric" });
      return f.format(new Date());
    } catch { /* fallback */ }
  }
  return "۱۴۰۴";
})();

export function Footer() {
  return (
    <footer className="border-t border-[#18181b] bg-[#09090b] mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <Link href="/" className="flex items-center gap-2 font-black text-lg text-[#fafafa] mb-4">
              <span className="text-[#3b82f6]">✦</span>
              کاریکسو
            </Link>
            <p className="text-sm text-[#71717a] leading-relaxed">
              پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین. خدمات خود را با اطمینان به متخصصین ماهر بسپارید.
            </p>
          </div>

          <div>
            <h4 className="font-bold text-sm text-[#fafafa] mb-4">خدمات</h4>
            <ul className="space-y-2">
              <li><Link href="/services/building-repair" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">تعمیرات ساختمان</Link></li>
              <li><Link href="/services/facilities" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">تاسیسات</Link></li>
              <li><Link href="/services/cleaning" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">نظافت</Link></li>
              <li><Link href="/services/digital" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">دیجیتال</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-bold text-sm text-[#fafafa] mb-4">دسترسی سریع</h4>
            <ul className="space-y-2">
              <li><Link href="/about" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">درباره ما</Link></li>
              <li><Link href="/contact" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">تماس با ما</Link></li>
              <li><Link href="/faq" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">سوالات متداول</Link></li>
              <li><Link href="/terms" className="text-sm text-[#71717a] hover:text-[#fafafa] transition-colors">قوانین و مقررات</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-bold text-sm text-[#fafafa] mb-4">پشتیبانی</h4>
            <ul className="space-y-2">
              <li className="text-sm text-[#71717a]">📞 ۰۲۱-۱۲۳۴۵۶۷۸</li>
              <li className="text-sm text-[#71717a]">📧 support@karixo.ir</li>
              <li className="text-sm text-[#71717a]">🕐 شنبه تا پنجشنبه ۹ الی ۱۸</li>
            </ul>
          </div>
        </div>

        {/* Bottom row: copyright + reserved slots for future official badges
            (eNamad, Samandehi, industry unions). Kept intentionally compact so
            Footer height matches the previous layout — badges live inline. */}
        <div className="mt-8 pt-6 border-t border-[#18181b]
          flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-[#52525b]">
            © {currentJalaliYear} کاریکسو. تمامی حقوق محفوظ است.
          </p>

          <div
            className="flex items-center gap-2"
            aria-label="مجوزهای رسمی"
          >
            {["اینماد", "ساماندهی", "اتحادیه"].map((label) => (
              <div
                key={label}
                title={`${label} — به‌زودی`}
                className="h-8 w-16 rounded-md border border-dashed border-[#27272a] bg-[#0d0d10]
                  flex items-center justify-center text-[9px] text-[#52525b]/80"
              >
                {label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
