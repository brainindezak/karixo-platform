"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { IDENTITY_CONSENT, type BasicStep, type IdentityStatus } from "@/core/identity/domain";

type Progress = { level: 0 | 1; status: IdentityStatus; freshOtp: boolean; canVerify: boolean; canRequestChange: boolean; lastCheckedAt: string | null; steps: { step: BasicStep; status: IdentityStatus }[] };
const labels: Record<IdentityStatus, string> = {
  VERIFIED: "تأیید شد", MISMATCH: "اطلاعات تطبیق نداشت", PENDING: "در حال بررسی",
  PROVIDER_UNAVAILABLE: "سرویس موقتاً در دسترس نیست یا نتیجهٔ قطعی دریافت نشد", PROVIDER_REJECTED: "استعلام پذیرفته نشد؛ این پیام به معنی عدم تطابق نیست",
  MANUAL_REVIEW: "نیازمند بررسی", EXPIRED: "منقضی‌شده", CANCELLED: "لغوشده", INCOMPLETE: "ناقص",
};
const errors: Record<string, string> = {
  FRESH_OTP_REQUIRED: "ابتدا دوباره با کد پیامکی وارد شوید و سپس به این صفحه بازگردید.",
  PROVIDER_UNAVAILABLE: labels.PROVIDER_UNAVAILABLE, BUDGET_LIMIT: "سقف تلاش در محیط آزمایش پر شده است. بعداً دوباره بررسی کنید.",
  INVALID_INPUT: "قالب کد ملی، تاریخ شمسی یا نام‌ها را بررسی کنید.", CHANGE_REVIEW: "تغییر اطلاعات هویتی به درخواست رسمی و بررسی نیاز دارد.",
};
const fields = [
  ["nationalCode", "کد ملی", 20], ["birthDate", "تاریخ تولد شمسی (سال/ماه/روز)", 20],
  ["firstName", "نام", 100], ["lastName", "نام خانوادگی", 100], ["fatherName", "نام پدر", 100],
] as const;
const steps = { otp: "کد پیامکی کاریکسو", shahkar: "مالکیت شمارهٔ موبایل", person: "تطبیق مشخصات هویتی" };
const button = "rounded-lg border border-current px-3 py-2 font-medium disabled:opacity-50";
const panel = "space-y-3 rounded-xl border border-slate-400/40 p-4";
const call = "/api/identity/me";
const genericError = "وضعیت دریافت نشد. بعداً دوباره وضعیت را بررسی کنید.";

export function IdentityPilotForm() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("PHONE");
  const key = useRef<string | null>(null);
  const read = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch(call, { cache: "no-store", signal });
      if (!r.ok) throw new Error();
      setProgress(await r.json());
    } catch { if (!signal?.aborted) setMessage(genericError); }
  }, []);
  useEffect(() => {
    const request = new AbortController();
    const kickoff = setTimeout(() => void read(request.signal), 0);
    return () => { clearTimeout(kickoff); request.abort(); };
  }, [read]);
  useEffect(() => {
    if (progress?.status !== "PENDING") return;
    const elapsed = setTimeout(() => void read(), 4000);
    return () => clearTimeout(elapsed);
  }, [progress, read]);

  async function submit(body: object): Promise<boolean> {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(call, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) { setMessage(errors[data.error] ?? genericError); return false; }
      setMessage(labels[data.status as IdentityStatus] ?? genericError);
      return true;
    } catch { setMessage("پاسخ دریافت نشد. پیش از ارسال مجدد، وضعیت را بررسی کنید."); return false; }
    finally { await read(); setBusy(false); }
  }
  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    if (values.get("consent") !== "yes") return;
    key.current ??= crypto.randomUUID();
    if (await submit({ action: "verify", idempotencyKey: key.current, consent: IDENTITY_CONSENT, ...Object.fromEntries(fields.map(([field]) => [field, values.get(field)])) })) {
      form.reset();
    }
  }
  return <>
    <section aria-labelledby="progress-heading" className={panel}>
      <h2 id="progress-heading" className="text-lg font-bold">وضعیت و پیشرفت</h2>
      {progress ? <>
        <p>سطح پایه: {labels[progress.status]}</p>
        {progress.lastCheckedAt && <p className="text-sm">آخرین بررسی: <time dateTime={progress.lastCheckedAt}>{new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(progress.lastCheckedAt))}</time></p>}
        <ul className="list-inside list-disc space-y-1 text-sm">
          {Object.entries(steps).map(([step, label]) => <li key={step}>{label}: {labels[progress.steps.find((item) => item.step === step)?.status ?? "INCOMPLETE"]}</li>)}
          <li>سطح متوسط (ویدئو): در این آزمایش فعال نیست</li>
          <li>سطح قوی (مجوز و نمایندگی): در این آزمایش فعال نیست</li>
        </ul>
      </> : <p>در انتظار دریافت وضعیت</p>}
      <button type="button" className={button} onClick={() => void read()} disabled={busy}>به‌روزرسانی وضعیت</button>
    </section>
    {progress && progress.level === 0 && progress.status !== "MANUAL_REVIEW" && progress.status !== "PENDING" && <section aria-labelledby="basic-heading" className={panel}>
      <h2 id="basic-heading" className="text-lg font-bold">تکمیل سطح پایه</h2>
      {!progress.canVerify ? <p>دسترسی آزمایشی به سرویس استعلام هنوز فعال نیست.</p> : !progress.freshOtp ? <p>{errors.FRESH_OTP_REQUIRED}</p> :
        <form className="grid gap-3 sm:grid-cols-2" autoComplete="off" onSubmit={verify} onChange={() => { key.current = null; }}>
          {fields.map(([field, label, length]) => <label className="grid gap-1 text-sm" key={field}>{label}
            <input aria-label={label} name={field} required maxLength={length} autoComplete="off" dir={field === "nationalCode" || field === "birthDate" ? "ltr" : "rtl"}
              inputMode={field === "nationalCode" ? "numeric" : undefined} className="min-w-0 rounded-lg border border-slate-500 p-2" />
          </label>)}
          <label className="flex items-start gap-2 text-sm leading-6 sm:col-span-2"><input aria-label="رضایت برای ارسال دادهٔ آزمایشی به سرویس استعلام" type="checkbox" name="consent" value="yes" required className="mt-1.5" />
            موافقم شمارهٔ حساب کاربری، کد ملی و تاریخ تولد آزمایشی برای استعلام مالکیت شماره و تطبیق هویت به API.ir ارسال شوند. نام‌ها در کاریکسو برای تطبیق استفاده می‌شوند.</label>
          <button className={button} disabled={busy}>ارسال برای استعلام</button>
        </form>}
    </section>}
    {progress?.canRequestChange && <section aria-labelledby="change-heading" className={panel}>
      <h2 id="change-heading" className="text-lg font-bold">درخواست اصلاح اطلاعات هویتی</h2>
      <p className="text-sm">ارسال درخواست، سطح تأیید آزمایشی را متوقف می‌کند. شماره یا کد ملی تغییر نمی‌کند و در این نسخه امکان تأیید اصلاح وجود ندارد.</p>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit({ action: "change", kind }); }}>
        <label className="flex flex-wrap items-center gap-2">نوع اصلاح
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-lg border border-slate-500 bg-transparent p-2">
            <option value="PHONE">شمارهٔ موبایل</option><option value="NATIONAL_CODE">کد ملی</option>
          </select>
        </label>
        <label className="flex gap-2 text-sm"><input aria-label="پذیرش توقف تأیید آزمایشی" type="checkbox" required /> توقف تأیید آزمایشی را می‌پذیرم.</label>
        <button className={button} disabled={busy || !progress.freshOtp}>ثبت درخواست اصلاح</button>
      </form>
    </section>}
    <p role="status" aria-live="polite" className="min-h-6 text-sm">{busy ? "در حال بررسی…" : message}</p>
  </>;
}
