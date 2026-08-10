"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Phone, User, Briefcase, ArrowLeft, ShieldCheck, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { LoginHeroPanel, LoginPageBackground } from "@/components/auth/LoginHeroPanel";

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
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleaned }),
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
        // Soft dark-navy base so the form side is never pure black on
        // mobile (on desktop the unified background layer covers this).
        background: "linear-gradient(180deg, #080d1c 0%, #0a1226 100%)",
      }}
    >
      <ToastContainer />

      {/* Single, continuous background for the whole screen — sits behind
          both columns so there is no seam or color break between them. */}
      <LoginPageBackground />

      {/* Right (desktop) - Premium brand hero, identical to the login screen */}
      <LoginHeroPanel
        title="شروع همکاری با کاریکسو"
        subtitle="حساب کاربری خود را ایجاد کنید و به شبکه خدمات حرفه‌ای کاریکسو بپیوندید."
        tagline={null}
      />

      {/* Left (desktop) / full-width (mobile) - Registration form */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-6 sm:p-12 overflow-y-auto">
        <div className="w-full max-w-md">
          <div className="lg:hidden text-center mb-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/karixo-logo.png"
              alt="کاریکسو"
              width={72}
              height={72}
              className="mx-auto mb-3 h-16 w-16 object-contain"
            />
            <h1 className="text-3xl font-black">کاریکسو</h1>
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
                <label className="block text-sm font-medium text-text-secondary mb-3">نوع حساب</label>
                <div className="grid grid-cols-2 gap-3">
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
                        {/* Clear selected indicator */}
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

              <Button
                className="mt-2 w-full py-[1.125rem] shadow-lg shadow-accent/20 transition-all
                  duration-200 ease-out hover:shadow-xl hover:shadow-accent/25 active:scale-[0.99]"
                size="lg"
                loading={loading}
                onClick={handleRegister}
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
              <Button
                className="w-full py-[1.125rem] shadow-lg shadow-accent/20 transition-all
                  duration-200 ease-out hover:shadow-xl hover:shadow-accent/25 active:scale-[0.99]"
                size="lg"
                loading={loading}
                onClick={handleVerify}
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
