"use client";

import { useEffect, useState, type FormEvent } from "react";
import { assuranceKinds, statuses, type AssuranceKind, type IdentityStatus } from "@/core/identity/domain";
import { changeFa, kindFa, reasonFa, statusFa } from "../assurance-panel";

interface Case { id:string; kind:AssuranceKind; status:IdentityStatus; policy_version:string; created_at:string; change_review:boolean }
interface Change { id:string; kind:string; state:string; created_at:string; ready?:boolean; dependency_snapshot?:{payments:number;qualifications:number;settlements:number;kiv:boolean} }
interface Detail { case?:Case; change?:Change; professional?:{service_slug:string;credential_type:string;has_document:boolean}; steps?:{step:string;status:IdentityStatus;reason:string;source:string;matching?:string;liveness?:string;speech?:string}[]; events?:{event:string;occurred_at:string}[]; decisions?:{decision:string;reason:string;created_at:string}[] }
const actionFa:Record<string,string>={ ACCEPT_DOCUMENT:"پذیرش مدرک (بدون اعطای سطح)", REJECT:"رد", REFER:"ارجاع", SUSPEND:"تعلیق", RECOMMEND_CHANGE:"پیشنهاد بررسی‌شده (نفر اول)", CONFIRM_CHANGE:"تأیید بررسی (نفر دوم)" };
const datetime=new Intl.DateTimeFormat("fa-IR",{dateStyle:"short",timeStyle:"short"});
const label="rounded-md border border-current px-3 py-2";
const api="/api/identity/admin";
export function ReviewPanel() {
  const [mode,setMode]=useState("case"), [filter,setFilter]=useState(""),[kind,setKind]=useState(""),[selected,setSelected]=useState(""),[after,setAfter]=useState(""),[next,setNext]=useState("");
  const [cases,setCases]=useState<Case[]>([]),[changes,setChanges]=useState<Change[]>([]),[detail,setDetail]=useState<Detail>();
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    const q=new URLSearchParams(selected?{[mode]:selected}:mode==="change"?{changes:"1"}:{});
    if(!selected){if(after)q.set("after",after);if(mode==="case"&&filter)q.set("status",filter);if(mode==="case"&&kind)q.set("kind",kind);}
    void fetch(`${api}?${q}`,{cache:"no-store",signal:abort.signal}).then(async(res)=>{
      const data=await res.json();
      if(!res.ok) {setCases([]);setChanges([]);setError(data.error==="STEP_UP_REQUIRED"?"ابتدا در پنل مدیریت با کلید عبور یا کد امنیتی احراز مجدد کنید.":"دسترسی به صف ممکن نیست.");return;}
      if(selected)setDetail(data);else {setCases(data.cases??[]);setChanges(data.changes??[]);setNext(data.next??"");}
    }).catch(()=>{if(!abort.signal.aborted)setError("دریافت اطلاعات ممکن نیست.");});
    return ()=>abort.abort();
  },[mode,filter,kind,selected,after,revision]);
  function clear(){setError("");setNotice("");setDetail(undefined);}
  function resetQueue(){clear();setAfter("");setNext("");setCases([]);setChanges([]);}
  async function action(e:FormEvent<HTMLFormElement>,policy=false){
    e.preventDefault(); const values=new FormData(e.currentTarget);
    clear();setBusy(true);
    try{
      const body=policy?{type:"policy",slug:values.get("slug"),reason:values.get("reason")}:{type:mode,id:selected,action:values.get("action"),reason:values.get("reason")};
      const res=await fetch(api,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!res.ok){const data=await res.json();setError(data.error==="STATE_CONFLICT"?"وضعیت پرونده اجازهٔ این تصمیم را نمی‌دهد؛ تأیید نفر دوم باید مستقل باشد.":"دسترسی ثبت تصمیم وجود ندارد یا ورودی نامعتبر است.");}else setNotice("تصمیم ثبت و ممیزی شد.");
      setRevision((value)=>value+1);
    }catch{setError("ثبت تصمیم انجام نشد.");setRevision((value)=>value+1);}finally{setBusy(false);}
  }
  const options=mode==="change"?["RECOMMEND_CHANGE","CONFIRM_CHANGE","REJECT","SUSPEND"]:[...(detail?.professional?.credential_type==="DOCUMENT"?["ACCEPT_DOCUMENT"]:[]),"REJECT","REFER","SUSPEND"];
  return <section className="space-y-4" aria-label="صف پرونده‌ها">
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {selected?<>
      <button type="button" className={label} onClick={()=>{clear();setSelected("");}}>بازگشت به صف</button>
      {detail&&<div className="space-y-3 break-words">
        <h2 className="text-lg font-bold">جزئیات پرونده</h2>
        {detail.case&&<><p>{kindFa[detail.case.kind]} — {statusFa[detail.case.status]}{detail.case.change_review?" — متوقف برای اصلاح":""}</p><p>سیاست: <bdi>{detail.case.policy_version}</bdi></p></>}
        {detail.change&&<><p>{changeFa[detail.change.state]}</p>{detail.change.dependency_snapshot&&<p>وابستگی‌ها هنگام ثبت: {detail.change.dependency_snapshot.payments} پرداخت، {detail.change.dependency_snapshot.settlements} برداشت، {detail.change.dependency_snapshot.qualifications} صلاحیت؛ KIV {detail.change.dependency_snapshot.kiv?"نیازمند تطبیق جداگانه":"در این محیط پیکربندی نشده"}.</p>}</>}
        {detail.professional?.has_document&&<a className="underline" href={`${api}/document/${selected}`} target="_blank" rel="noreferrer">مشاهدهٔ مدرک خصوصی (ثبت ممیزی)</a>}
        <ul>{detail.steps?.map((s)=><li key={s.step}><bdi>{`${s.step}: ${s.status} (${s.source}; ${s.reason})`}{s.matching!=null?` — face ${s.matching}, liveness ${s.liveness}, speech ${s.speech}`:""}</bdi></li>)}</ul>
        <h3 className="font-bold">تاریخچه</h3>
        <ul>{detail.events?.map((e,i)=><li key={i}><time dateTime={e.occurred_at}>{datetime.format(new Date(e.occurred_at))}</time> — <bdi>{e.event}</bdi></li>)}</ul>
        <ul>{detail.decisions?.map((d,i)=><li key={i}><time dateTime={d.created_at}>{datetime.format(new Date(d.created_at))}</time> — {actionFa[d.decision]}: {reasonFa[d.reason]}</li>)}</ul>
        {(mode==="change"||detail.case?.kind!=="BASIC")&&<form className="grid gap-3 sm:grid-cols-2" onSubmit={action}>
          <label className="grid gap-1">تصمیم<select name="action" className={`${label} bg-transparent`}>{options.map((a)=><option key={a} value={a}>{actionFa[a]}</option>)}</select></label>
          <label className="grid gap-1">دلیل<select name="reason" className={`${label} bg-transparent`}>{Object.entries(reasonFa).map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>
          <button className={label} disabled={busy}>ثبت تصمیم</button>
        </form>}
      </div>}
    </>:<>
      <label className="flex flex-wrap items-center gap-2">صف<select value={mode} className={`${label} bg-transparent`} onChange={(e)=>{resetQueue();setMode(e.target.value);}}><option value="case">پرونده‌های احراز</option><option value="change">درخواست‌های اصلاح</option></select></label>
      {mode==="case"&&<div className="flex flex-wrap gap-3">
        <label className="flex flex-wrap items-center gap-2">وضعیت<select className={`${label} bg-transparent`} value={filter} onChange={(e)=>{resetQueue();setFilter(e.target.value);}}><option value="">همهٔ وضعیت‌ها</option>{statuses.map((s)=><option key={s} value={s}>{statusFa[s]}</option>)}</select></label>
        <label className="flex flex-wrap items-center gap-2">نوع<select className={`${label} bg-transparent`} value={kind} onChange={(e)=>{resetQueue();setKind(e.target.value);}}><option value="">همهٔ انواع</option>{assuranceKinds.map((k)=><option key={k} value={k}>{kindFa[k]}</option>)}</select></label>
      </div>}
      <ul className="space-y-2">{(mode==="case"?cases:changes).map((c)=><li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-500/40 p-2">
        <time dateTime={c.created_at}>{datetime.format(new Date(c.created_at))}</time> — {"status" in c?`${kindFa[c.kind]}: ${statusFa[c.status]}`:changeFa[c.state]}
        <button type="button" className={label} onClick={()=>{clear();setSelected(c.id);}}>جزئیات <bdi>{c.id.slice(0,8)}</bdi></button></li>)}</ul>
      {(after||next)&&<div className="flex gap-3">{after&&<button type="button" className={label} onClick={resetQueue}>صفحهٔ اول</button>}{next&&<button type="button" className={label} onClick={()=>{clear();setAfter(next);setNext("");}}>صفحهٔ بعد</button>}</div>}
      <details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">سخت‌تر کردن سیاست برای یک خدمت (فقط مدیر ارشد مجاز)</summary>
        <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={(e)=>void action(e,true)}>
          <label className="grid gap-1">شناسهٔ خدمت<input aria-label="شناسه خدمت" name="slug" maxLength={200} required className={label}/></label><label className="grid gap-1">دلیل<select name="reason" className={`${label} bg-transparent`}><option value="REGULATORY">الزام قانونی</option><option value="FRAUD_RISK">ریسک تقلب</option><option value="SAFETY">ایمنی</option></select></label>
          <button className={label} disabled={busy}>الزام مسیر بررسی انسانی</button>
        </form>
      </details>
    </>}
  </section>;
}
