"use client";

import { useEffect, useState } from "react";
import { statuses, type IdentityStatus } from "@/core/identity/domain";

interface Case { id: string; status: IdentityStatus; policy_version: string; created_at: string; change_review: boolean }
interface Detail { case: Case; steps: { step: string; status: IdentityStatus; reason: string; source: string }[]; events: { event: string; occurred_at: string }[] }
const datetime = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" });
const label = "rounded-md border border-current px-3 py-2";
export function ReviewPanel() {
  const [filter, setFilter] = useState("");
  const [caseId, setCaseId] = useState("");
  const [cases, setCases] = useState<Case[]>([]);
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    const query = new URLSearchParams(caseId ? { case: caseId } : filter ? { status: filter } : {});
    void fetch(`/api/identity/admin?${query}`, { cache: "no-store", signal: abort.signal }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) { setCases([]); return setError(data.error === "STEP_UP_REQUIRED" ? "ابتدا در پنل مدیریت با کلید عبور یا کد امنیتی احراز مجدد کنید." : "دسترسی به صف ممکن نیست."); }
      if (caseId) setDetail(data); else setCases(data.cases);
    }).catch(() => { if (!abort.signal.aborted) setError("دریافت اطلاعات ممکن نیست."); });
    return () => abort.abort();
  }, [caseId, filter]);
  function navigate(nextCase: string, nextFilter = filter) { setError(""); setDetail(undefined); if (nextFilter !== filter) setCases([]); setCaseId(nextCase); setFilter(nextFilter); }
  return <section className="space-y-4" aria-label="صف پرونده‌ها">
    {error && <p role="alert">{error}</p>}
    {caseId ? <>
      <button type="button" className={label} onClick={() => navigate("")}>بازگشت به صف</button>
      {detail && <div className="space-y-3 break-words">
        <h2 className="text-lg font-bold">جزئیات پرونده</h2>
        <p>وضعیت: <bdi>{detail.case.status}</bdi>{detail.case.change_review ? " — سطح برای بررسی اصلاح متوقف شده است" : ""}</p>
        <p>نسخهٔ سیاست: <bdi>{detail.case.policy_version}</bdi></p>
        <ul>{detail.steps.map((step) => <li key={step.step}><bdi>{`${step.step}: ${step.status} (${step.source}; ${step.reason})`}</bdi></li>)}</ul>
        <h3 className="font-bold">تاریخچهٔ پرونده</h3>
        <ul>{detail.events.map((event, index) => <li key={index}><time dateTime={event.occurred_at}>{datetime.format(new Date(event.occurred_at))}</time> — <bdi>{event.event}</bdi></li>)}</ul>
      </div>}
    </> : <>
      <label className="flex flex-wrap items-center gap-2">فیلتر وضعیت
        <select className={`${label} bg-transparent`} value={filter} onChange={(e) => navigate("", e.target.value)}>
          <option value="">همهٔ وضعیت‌ها</option>{statuses.map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
      <ul className="space-y-2">{cases.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-500/40 p-2">
        <time dateTime={item.created_at}>{datetime.format(new Date(item.created_at))}</time><bdi>{item.status}</bdi>
        {item.change_review && <span>اصلاح در انتظار بررسی</span>}
        <button type="button" className={label} onClick={() => navigate(item.id)}>جزئیات <bdi>{item.id.slice(0, 8)}</bdi></button>
      </li>)}</ul>
    </>}
  </section>;
}
