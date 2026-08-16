"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Phone, User, Briefcase, ArrowLeft, ShieldCheck, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast } from "@/components/ui/Toast";
import { broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { KarixoLogo } from "@/components/ui/KarixoLogo";
import { LoginHeroPanel, LoginPageBackground } from "@/components/auth/LoginHeroPanel";
import { CURRENT_TERMS_VERSION, TERMS_ROUTE } from "@/core/legal/terms";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultRole = (searchParams.get("role") as "client" | "specialist") || "client";

  const [role, setRole] = useState<"client" | "specialist">(defaultRole);
  const [step, setStep] = useState<"info" | "otp">("info");
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
  });
  const [otp, setOtp] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);

  const validateTerms = (): boolean => {
    if (!acceptedTerms) {
      setTermsError("برای ادامه باید شرایط و ضوابط را بپذیرید");
      showToast("error", "پذیرش شرایط و ضوابط الزامی است");
      return false;
    }
    setTermsError(null);
    return true;
  };

  const handleRegister = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) {
      showToast("error", "نام و نام خانوادگی الزامی است");
      return;
    }
    const cleaned = form.phone.replace(/[\s\-()]+/g, "");
    if (!/^09\d{9}$/.test(cleaned)) {
      showToast("error", "شماره موبایل معتبر نیست");
      return;
    }
    if (!validateTerms()) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleaned, register: true }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "کد تایید ارسال شد");
        setStep("otp");
        if (data._dev_otp) setOtp(data._dev_otp);
      } else {
        showToast("error", data.message || "خطا");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (otp.length !== 6) {
      showToast("error", "کد ۶ رقمی را وارد کنید");
      return;
    }
    if (!validateTerms()) return;

    setLoading(true);
    try {
      const cleaned = form.phone.replace(/[\s\-()]+/g, "");
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: cleaned,
          code: otp,
          register: true,
          firstName: form.firstName,
          lastName: form.lastName,
          role,
          acceptedTerms: true,
          termsVersion: CURRENT_TERMS_VERSION,
        }),
      });
      const data = await res.json();
      if (res.ok && data.data?.token) {
        // Session is an HttpOnly cookie — the raw token is never stored client-side.
        localStorage.setItem(
          "karixo_user",
          JSON.stringify({ ...data.data.user, firstName: form.firstName, lastName: form.lastName, role })
        );
        broadcastAuthChange();
        showToast("success", "ثبت‌نام با موفقیت انجام شد. خوش آمدید!");
        setTimeout(() => {
          if (role === "specialist") router.push("/specialist/verification");
          else router.push("/client/dashboard");
        }, 800);
      } else {
        if (data.error === "TERMS_NOT_ACCEPTED" || data.error === "TERMS_VERSION_MISMATCH") {
          setTermsError(data.message);
        }
        showToast("error", data.message || "کد تایید نامعتبر است");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex"
      style={{
        background: "linear-gradient(180deg, #080d1c 0%, #0a1226 100%)",
      }}
    >
      {/* ToastContainer is rendered once globally in the root layout —
          mounting a second one here used to steal/null the shared toast
          handler and silently swallow login-page error toasts. */}
      <LoginPageBackground />
      <LoginHeroPanel
        title="شروع همکاری با کاریکسو"
        subtitle="حساب کاربری خود را ایجاد کنید و به شبکه خدمات حرفه‌ای کاریکسو بپیوندید."
        tagline={null}
      />

      <div className="relative z-10 flex-1 flex items-center justify-center p-6 sm:p-12 overflow-y-auto">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex justify-center mb-8">
            <KarixoLogo size={48} />
          </div>

          <div className="mb-8">
            <h2 className="text-2xl font-bold mb-2">
              {step === "info" ? "ایجاد حساب کاربری" : "تایید شماره موبایل"}
            </h2>
            <p className="text-sm text-text-secondary">
              {step === "info" ? "نوع حساب و اطلاعات خود را وارد کنید" : `کد ۶ رقمی ارسال شده به ${form.phone}`}
            </p>
          </div>

          {step === "info" ? (
            <div className="space-y-5">
              {/* Role selection */}
              <div className="mb-8">
                <span id="account-type-label" className="block text-sm font-medium text-text-secondary mb-3">نوع حساب</span>
                <div className="grid grid-cols-2 gap-3" role="group" aria-labelledby="account-type-label">
                  {([
                    { key: "client" as const, icon: User, title: "مشتری", desc: "دریافت خدمات" },
                    { key: "specialist" as const, icon: Briefcase, title: "متخصص", desc: "ارائه خدمات" },
                  ]).map((option) => {
                    const OptionIcon = option.icon;
                    const selected = role === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setRole(option.key)}
                        className={`group relative min-h-[132px] rounded-2xl border-2 p-6 text-right
                          transition-all duration-200 ease-out outline-none
                          focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2
                          focus-visible:ring-offset-[#0a1226] active:scale-[0.985] ${
                            selected
                              ? "border-accent bg-accent/12 shadow-lg shadow-accent/10"
                              : "border-border bg-white/[0.02] hover:border-border-light hover:bg-white/[0.04]"
                          }`}
                      >
                        <span
                          className={`absolute left-4 top-4 flex h-5 w-5 items-center justify-center rounded-full
                            transition-all duration-200 ${
                              selected
                                ? "scale-100 bg-accent opacity-100"
                                : "scale-75 bg-transparent opacity-0"
                            }`}
                        >
                          <Check size={12} className="text-white" />
                        </span>

                        <OptionIcon
                          size={30}
                          className={`transition-colors duration-200 ${
                            selected ? "text-accent" : "text-text-muted group-hover:text-text-secondary"
                          }`}
                        />
                        <div className="mt-3 text-base font-bold">{option.title}</div>
                        <div className="mt-1 text-xs text-text-muted">{option.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="نام"
                  placeholder="علی"
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  required
                />
                <Input
                  label="نام خانوادگی"
                  placeholder="محمدی"
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  required
                />
              </div>

              <Input
                label="شماره موبایل"
                placeholder="09123456789"
                type="tel"
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                icon={<Phone size={18} />}
                required
              />

              {/* Terms Acceptance — Production ready, accessible */}
              <div className="pt-2">
                <div
                  className={`group relative flex items-start gap-3 rounded-2xl border p-4 transition-all
                    ${termsError ? "border-danger/50 bg-danger/5" : "border-border bg-white/[0.02] hover:bg-white/[0.04]"}
                  `}
                >
                  <div className="relative flex items-center justify-center pt-0.5">
                    <input
                      id="accept-terms"
                      type="checkbox"
                      aria-label="پذیرش قوانین و شرایط استفاده"
                      checked={acceptedTerms}
                      onChange={(e) => {
                        setAcceptedTerms(e.target.checked);
                        if (e.target.checked) setTermsError(null);
                      }}
                      aria-describedby={termsError ? "terms-error" : "terms-description"}
                      aria-invalid={!!termsError}
                      className="peer h-5 w-5 shrink-0 appearance-none rounded-md border-2 border-border bg-bg
                        checked:border-accent checked:bg-accent transition-all
                        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2
                        focus-visible:ring-offset-[#0a1226] cursor-pointer"
                    />
                    <Check
                      size={14}
                      className="pointer-events-none absolute text-white opacity-0 peer-checked:opacity-100 transition-opacity"
                      aria-hidden="true"
                    />
                  </div>
                  {/* Associated with the checkbox above via htmlFor; the rule
                      only recognises nested controls. */}
                  {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
                  <label htmlFor="accept-terms" className="flex-1 cursor-pointer text-sm leading-relaxed">
                    <span id="terms-description" className="text-text-secondary">
                      <Link
                        href={TERMS_ROUTE}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-accent underline-offset-4 hover:underline focus-visible:underline outline-none"
                        onClick={(e) => e.stopPropagation()}
                      >
                        شرایط و ضوابط KARIXO
                      </Link>
                      <span className="mr-1">را مطالعه کرده‌ام و می‌پذیرم.</span>
                    </span>
                  </label>
                </div>
                {termsError && (
                  <p
                    id="terms-error"
                    role="alert"
                    className="mt-2 flex items-center gap-1.5 text-xs text-danger animate-fade-in"
                  >
                    <AlertCircle size={14} aria-hidden="true" />
                    {termsError}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-text-faint leading-relaxed">
                  با ثبت‌نام، نسخه {CURRENT_TERMS_VERSION} شرایط و ضوابط را می‌پذیرید. این پذیرش در حساب شما ذخیره می‌شود.
                </p>
              </div>

              <Button
                className="mt-2 w-full py-[1.125rem] shadow-lg shadow-accent/20 transition-all
                  duration-200 ease-out hover:shadow-xl hover:shadow-accent/25 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                size="lg"
                loading={loading}
                onClick={handleRegister}
                disabled={!acceptedTerms}
                aria-describedby={termsError ? "terms-error" : undefined}
              >
                دریافت کد تایید
                <ArrowLeft size={18} className="mr-1" />
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              <Input
                label="کد تایید"
                placeholder="۱۲۳۴۵۶"
                type="text"
                dir="ltr"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                className="text-center text-2xl font-bold tracking-widest"
              />

              {/* Terms reminder on OTP step */}
              <div className="flex items-start gap-2 rounded-xl bg-surface border border-border p-3">
                <input
                  id="accept-terms-otp"
                  type="checkbox"
                  aria-label="پذیرش قوانین و شرایط استفاده"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (e.target.checked) setTermsError(null);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-2 border-border bg-bg checked:border-accent checked:bg-accent cursor-pointer"
                />
                <label htmlFor="accept-terms-otp" className="text-xs text-text-secondary leading-relaxed cursor-pointer">
                  تایید می‌کنم
                  <Link href={TERMS_ROUTE} target="_blank" className="mx-1 font-semibold text-accent hover:underline">
                    شرایط و ضوابط
                  </Link>
                  را پذیرفته‌ام (نسخه {CURRENT_TERMS_VERSION})
                </label>
              </div>
              {termsError && (
                <p role="alert" className="flex items-center gap-1 text-xs text-danger">
                  <AlertCircle size={12} />
                  {termsError}
                </p>
              )}

              <Button
                className="w-full py-[1.125rem] shadow-lg shadow-accent/20 transition-all
                  duration-200 ease-out hover:shadow-xl hover:shadow-accent/25 active:scale-[0.99] disabled:opacity-50"
                size="lg"
                loading={loading}
                onClick={handleVerify}
                disabled={!acceptedTerms}
              >
                <ShieldCheck size={18} />
                تایید و ثبت‌نام
              </Button>
              <button
                onClick={() => setStep("info")}
                className="w-full text-sm text-text-secondary hover:text-text transition-colors"
              >
                اصلاح اطلاعات
              </button>
            </div>
          )}

          <div className="mt-10 border-t border-white/[0.07] pt-6">
            <p className="flex items-center justify-center gap-1.5 text-sm text-text-muted">
              <span>حساب کاربری دارید؟</span>
              <Link
                href="/login"
                className="rounded font-semibold text-[#60a5fa] underline-offset-4 transition-colors
                  hover:text-[#93c5fd] hover:underline focus-visible:underline"
              >
                وارد شوید
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <RegisterForm />
    </Suspense>
  );
}
