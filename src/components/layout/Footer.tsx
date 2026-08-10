import Link from "next/link";
import { Phone, Mail, Clock } from "lucide-react";

// Current Jalali year — computed identically on the server and the client
// (both run the same ICU formatter over `new Date()`), so SSR and hydration
// always render the same value. No window check, no hardcoded fallback.
function getCurrentJalaliYear(): string {
  try {
    const f = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric" });
    return f.format(new Date());
  } catch {
    // Extreme fallback: Gregorian year − 621 ≈ Jalali year (pure arithmetic,
    // deterministic on both sides).
    return String(new Date().getFullYear() - 621);
  }
}

const currentJalaliYear = getCurrentJalaliYear();

export function Footer() {
  return (
    <footer className="border-t border-surface bg-bg mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <Link href="/" className="flex items-center gap-2 font-black text-lg text-text mb-4">
              <span className="text-accent">✦</span>
              کاریکسو
            </Link>
            <p className="text-sm text-text-muted leading-relaxed">
              پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین. خدمات خود را با اطمینان به متخصصین ماهر بسپارید.
            </p>
          </div>

          <div>
            <h4 className="font-bold text-sm text-text mb-4">خدمات</h4>
            <ul className="space-y-2">
              <li><Link href="/services/building-repair" className="text-sm text-text-muted hover:text-text transition-colors">تعمیرات ساختمان</Link></li>
              <li><Link href="/services/facilities" className="text-sm text-text-muted hover:text-text transition-colors">تاسیسات</Link></li>
              <li><Link href="/services/cleaning" className="text-sm text-text-muted hover:text-text transition-colors">نظافت</Link></li>
              <li><Link href="/services/digital" className="text-sm text-text-muted hover:text-text transition-colors">دیجیتال</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-bold text-sm text-text mb-4">دسترسی سریع</h4>
            <ul className="space-y-2">
              <li><Link href="/about" className="text-sm text-text-muted hover:text-text transition-colors">درباره ما</Link></li>
              <li><Link href="/contact" className="text-sm text-text-muted hover:text-text transition-colors">تماس با ما</Link></li>
              <li><Link href="/faq" className="text-sm text-text-muted hover:text-text transition-colors">سوالات متداول</Link></li>
              <li><Link href="/terms" className="text-sm text-text-muted hover:text-text transition-colors">قوانین و مقررات</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-bold text-sm text-text mb-4">پشتیبانی</h4>
            <ul className="space-y-2">
              <li className="flex items-center gap-2 text-sm text-text-muted">
                <Phone size={14} aria-hidden="true" className="shrink-0 text-text-faint" />
                <span dir="ltr">۰۲۱-۱۲۳۴۵۶۷۸</span>
              </li>
              <li className="flex items-center gap-2 text-sm text-text-muted">
                <Mail size={14} aria-hidden="true" className="shrink-0 text-text-faint" />
                support@karixo.ir
              </li>
              <li className="flex items-center gap-2 text-sm text-text-muted">
                <Clock size={14} aria-hidden="true" className="shrink-0 text-text-faint" />
                شنبه تا پنجشنبه ۹ الی ۱۸
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom row: copyright + reserved slots for future official badges
            (eNamad, Samandehi, industry unions). Kept intentionally compact so
            Footer height matches the previous layout — badges live inline. */}
        <div className="mt-8 pt-6 border-t border-surface
          flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-text-faint">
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
                className="h-8 w-16 rounded-md border border-dashed border-border bg-surface flex
                  items-center justify-center text-[9px] text-text-faint/80"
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
