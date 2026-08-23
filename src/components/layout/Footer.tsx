import Link from "next/link";
import Image from "next/image";
import { Mail, Clock, ShieldCheck } from "lucide-react";

function getCurrentJalaliYear(): string {
  try {
    const f = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric" });
    return f.format(new Date());
  } catch {
    return String(new Date().getFullYear() - 621);
  }
}

const currentJalaliYear = getCurrentJalaliYear();

export function Footer() {
  return (
    <footer className="border-t border-zinc-800/80 bg-[#050507] mt-auto relative overflow-hidden">
      {/* Subtle bottom ambient glow */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-blue-600/5 blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 relative z-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Col 1: Brand & Mission */}
          <div className="space-y-4">
            <Link href="/" className="flex items-center gap-2.5 font-black text-xl text-white">
              <Image
                src="/brand/logo/karixo-logo.png"
                alt="کاریکسو"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
              <span className="text-white font-black tracking-tight">کاریکسو</span>
            </Link>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              پلتفرم مدرن ارتباط کارفرمایان با برترین متخصصین سراسر کشور. پرداخت، قرارداد و وضعیت مالی معامله در کاریکسو شفاف و قابل پیگیری است.
            </p>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full w-fit">
              <ShieldCheck size={14} />
              <span>پوشش ۳۱ استان کشور</span>
            </div>
          </div>

          {/* Col 2: Services */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              خدمات پرطرفدار
            </h4>
            <ul className="space-y-2.5 text-xs sm:text-sm">
              <li>
                <Link href="/services/facilities" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  تاسیسات و سرمایش/گرمایش
                </Link>
              </li>
              <li>
                <Link href="/services/building-repair" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  تعمیرات و بازسازی ساختمان
                </Link>
              </li>
              <li>
                <Link href="/services/cleaning" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  خدمات بهداشت و نظافت
                </Link>
              </li>
              <li>
                <Link href="/services/digital" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  خدمات دیجیتال، وب و سئو
                </Link>
              </li>
              <li>
                <Link href="/services" className="text-blue-400 hover:text-blue-300 font-medium">
                  مشاهده همه دسته‌بندی‌ها ←
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Quick Links */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              دسترسی سریع
            </h4>
            <ul className="space-y-2.5 text-xs sm:text-sm">
              <li>
                <Link href="/explore" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  کاوش در بازار پروژه‌ها
                </Link>
              </li>
              <li>
                <Link href="/specialists" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  فهرست متخصصان احراز شده
                </Link>
              </li>
              <li>
                <Link href="/about" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  درباره کاریکسو
                </Link>
              </li>
              <li>
                <Link href="/faq" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  سوالات متداول
                </Link>
              </li>
              <li>
                <Link href="/terms" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  قوانین، پرداخت و تسویه
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="text-zinc-400 hover:text-blue-400 transition-colors">
                  حریم خصوصی
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Support & Contact */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              مرکز پشتیبانی
            </h4>
            <ul className="space-y-3 text-xs sm:text-sm">
              <li className="flex items-center gap-2.5 text-zinc-400">
                <Mail size={15} aria-hidden="true" className="shrink-0 text-blue-400" />
                <span>support@karixo.ir</span>
              </li>
              <li className="flex items-center gap-2.5 text-zinc-400">
                <Clock size={15} aria-hidden="true" className="shrink-0 text-blue-400" />
                <span>شنبه تا پنجشنبه ۹ الی ۱۸</span>
              </li>
              <li>
                <Link href="/contact" className="text-blue-400 hover:text-blue-300 font-medium transition-colors">
                  صفحه تماس و ارتباط با ما ←
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom row */}
        <div className="mt-12 pt-6 border-t border-zinc-800/80 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-zinc-400">
            © {currentJalaliYear} کاریکسو. تمامی حقوق محفوظ است.
          </p>

          <div className="flex items-center gap-3">
            <Link href="/privacy" className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors">
              حریم خصوصی
            </Link>
            <span className="text-zinc-700">|</span>
            <Link href="/terms" className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors">
              قوانین
            </Link>
            <span className="text-zinc-700">|</span>
            <Link href="/contact" className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors">
              تماس
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
export default Footer;
