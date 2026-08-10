"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Phone, ArrowLeft, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast } from "@/components/ui/Toast";
import { broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { LoginHeroPanel, LoginPageBackground } from "@/components/auth/LoginHeroPanel";
import { DevQuickLoginPanel } from "@/components/dev/DevQuickLoginPanel";
import { DEV_TOOLS_ENABLED } from "@/core/dev/devMode";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(0);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((t) => t - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleRequestOtp = async () => {
    const cleaned = phone.replace(/[\s\-()]+/g, "");
    if (!/^09\d{9}$/.test(cleaned)) {
      showToast("error", "شماره موبایل معتبر نیست. مثال: ۰۹۱۲۳۴۵۶۷۸۹");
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
        setStep("otp");
        setTimer(120);
        showToast("success", "کد تایید ارسال شد");
        // Auto-fill in dev
        if (data._dev_otp) {
          setOtp(data._dev_otp.split(""));
        }
        setTimeout(() => otpRefs.current[0]?.focus(), 100);
      } else {
        showToast("error", data.message || "خطا در ارسال کد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);

    // Auto-advance
    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }

    // Auto-submit
    if (newOtp.every((d) => d) && newOtp.join("").length === 6) {
      handleVerifyOtp(newOtp.join(""));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (code?: string) => {
    const finalCode = code || otp.join("");
    if (finalCode.length !== 6) {
      showToast("error", "کد تایید ۶ رقمی را وارد کنید");
      return;
    }
    setLoading(true);
    try {
      const cleaned = phone.replace(/[\s\-()]+/g, "");
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleaned, code: finalCode }),
      });
      const data = await res.json();
      if (res.ok && data.data?.token) {
        // Session is an HttpOnly cookie — the raw token is never stored client-side.
        localStorage.setItem("karixo_user", JSON.stringify(data.data.user));
        broadcastAuthChange();
        showToast("success", "خوش آمدید!");

        const role = data.data.user.role;
        if (nextUrl) {
          router.push(nextUrl as never);
        } else if (role === "admin" || role === "super_admin") {
          router.push("/admin/dashboard");
        } else if (role === "specialist") {
          router.push("/specialist/dashboard");
        } else {
          router.push("/client/dashboard");
        }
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
    <div className="min-h-screen flex">
      {/* Single, continuous background for the whole screen — sits behind
          both columns so there is no seam or color break between them. */}
      <LoginPageBackground />

      {/* Right (desktop) - Premium brand hero, unchanged column width (w-1/2) */}
      <LoginHeroPanel />

      {/* Left (desktop) / full-width (mobile) - Login form */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="lg:hidden text-center mb-10">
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
              {step === "phone" ? "ورود به حساب" : "تایید کد"}
            </h2>
            <p className="text-sm text-text-secondary">
              {step === "phone"
                ? "شماره موبایل خود را وارد کنید"
                : `کد ۶ رقمی ارسال شده به ${phone} را وارد کنید`}
            </p>
          </div>

          {step === "phone" ? (
            <div className="space-y-4">
              <Input
                label="شماره موبایل"
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                icon={<Phone size={18} />}
                type="tel"
                dir="ltr"
                required
              />
              <Button
                className="w-full"
                size="lg"
                onClick={handleRequestOtp}
                loading={loading}
              >
                دریافت کد تایید
                <ArrowLeft size={18} className="mr-1" />
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex justify-center gap-2" dir="ltr">
                {otp.map((digit, i) => (
                  <input
                    key={i}
                    ref={(el) => { otpRefs.current[i] = el; }}
                    value={digit}
                    onChange={(e) => handleOtpChange(i, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(i, e)}
                    maxLength={1}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label={`رقم ${i + 1} کد تایید`}
                    className="w-12 h-14 bg-surface border border-border rounded-2xl text-center text-xl 
                      font-bold text-text outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
                      transition-all"
                  />
                ))}
              </div>

              <Button
                className="w-full"
                size="lg"
                onClick={() => handleVerifyOtp()}
                loading={loading}
                disabled={otp.some((d) => !d)}
              >
                تایید و ورود
                <KeyRound size={18} className="mr-1" />
              </Button>

              <div className="text-center">
                {timer > 0 ? (
                  <p className="text-sm text-text-muted">
                    ارسال مجدد کد تا{" "}
                    {(Math.floor(timer / 60)).toLocaleString("fa-IR")}:
                    {(timer % 60).toLocaleString("fa-IR", { minimumIntegerDigits: 2 })}
                  </p>
                ) : (
                  <button
                    onClick={handleRequestOtp}
                    className="text-sm text-accent hover:underline"
                  >
                    ارسال مجدد کد
                  </button>
                )}
              </div>

              <button
                onClick={() => setStep("phone")}
                className="w-full text-sm text-text-secondary hover:text-text transition-colors"
              >
                اصلاح شماره موبایل
              </button>
            </div>
          )}

          <div className="mt-8 pt-8 border-t border-border text-center">
            <p className="text-sm text-text-muted">
              حساب کاربری ندارید؟{" "}
              <Link href="/register" className="text-accent hover:underline font-medium">
                ثبت‌نام کنید
              </Link>
            </p>
          </div>

          {/* Developer Quick Login — code is always present, but only ever
              rendered when DEV_TOOLS_ENABLED is true (dev or mock mode).
              Real end-users in production never see this section. */}
          {DEV_TOOLS_ENABLED && <DevQuickLoginPanel />}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <LoginForm />
    </Suspense>
  );
}
