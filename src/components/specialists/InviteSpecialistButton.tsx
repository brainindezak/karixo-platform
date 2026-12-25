"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, MailCheck, Send, X } from "lucide-react";
import { authHeaders } from "@/components/auth/session";

type OpenRequest = {
  id: string;
  title?: string | null;
  status?: string | null;
};

/**
 * Marketplace v2 channel B entry point on the public specialist profile:
 * an authenticated customer picks one of their open requests and invites
 * this specialist to offer on it. The invitation creates no contract and
 * no financial obligation — the specialist still submits a real offer and
 * the customer accepts it through the unified workflow.
 */
export function InviteSpecialistButton({ specialistId }: { specialistId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    setError(null);
    setDone(false);
    if (!next || requests.length > 0) return;
    setLoading(true);
    try {
      const res = await fetch("/api/requests?status=waiting_for_offers", { headers: { ...authHeaders() } });
      const data = await res.json().catch(() => null);
      if (res.status === 401 || res.status === 403) {
        setError("برای دعوت متخصص ابتدا وارد حساب مشتری شوید.");
        return;
      }
      if (!res.ok || !data?.success) {
        setError(data?.message || "خطا در دریافت درخواست‌های شما");
        return;
      }
      const rows: OpenRequest[] = Array.isArray(data.data?.requests) ? data.data.requests : [];
      setRequests(rows);
      if (rows.length > 0) setSelectedId(rows[0].id);
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  const send = async () => {
    if (!selectedId) {
      setError("یک درخواست باز را انتخاب کنید");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/requests/${encodeURIComponent(selectedId)}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          specialistIds: [specialistId],
          note: note.trim() ? note.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.message || "ارسال دعوت ناموفق بود");
        return;
      }
      const skipped: string[] = data.data?.skippedSpecialistIds ?? [];
      if (skipped.includes(specialistId)) {
        setError("این متخصص قبلاً برای این درخواست دعوت شده است.");
        return;
      }
      setDone(true);
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="surface-card mt-4 space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">دعوت این متخصص به پروژه</h2>
        <button
          type="button"
          onClick={() => void toggle()}
          className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white"
          aria-expanded={open}
        >
          {open ? <X size={16} /> : <Send size={16} />}
          درخواست پیشنهاد از این متخصص
        </button>
      </div>
      <p className="text-xs leading-6 text-text-secondary">
        می‌توانید یکی از درخواست‌های باز خود را انتخاب کنید تا این متخصص مستقیماً دعوت شود و پیشنهادش را برای همان پروژه ثبت کند.
      </p>

      {open && (
        <div className="space-y-3 border-t border-border pt-3">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Loader2 className="animate-spin" size={16} /> در حال بارگذاری درخواست‌های شما…
            </p>
          ) : done ? (
            <p className="flex items-start gap-2 rounded-lg bg-green-500/10 p-3 text-sm text-green-300">
              <MailCheck className="mt-0.5 shrink-0" size={16} />
              <span>دعوت ارسال شد. پس از ثبت پیشنهاد توسط متخصص، آن را در بخش پیشنهادهای درخواست می‌بینید.</span>
            </p>
          ) : requests.length === 0 && !error ? (
            <p className="text-sm text-text-secondary">
              درخواست بازی ندارید.{" "}
              <Link href="/client/create-request" className="text-accent hover:underline">درخواست جدید ثبت کنید</Link>{" "}
              و بعد از ثبت، از همین‌جا این متخصص را دعوت کنید.
            </p>
          ) : (
            <>
              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-text-secondary">انتخاب درخواست</legend>
                {requests.map((request) => (
                  <label key={request.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <input
                      type="radio"
                      name="invite-request"
                      value={request.id}
                      aria-label={request.title || "درخواست بدون عنوان"}
                      checked={selectedId === request.id}
                      onChange={() => setSelectedId(request.id)}
                    />
                    <span className="truncate">{request.title || "درخواست بدون عنوان"}</span>
                  </label>
                ))}
              </fieldset>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-text-secondary">یادداشت برای متخصص (اختیاری)</span>
                <textarea
                  aria-label="یادداشت برای متخصص"
                  value={note}
                  onChange={(e) => setNote(e.target.value.slice(0, 500))}
                  rows={3}
                  className="w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm"
                  placeholder="مثلاً زمان‌بندی یا جزئیات مهم پروژه…"
                />
              </label>
              <button
                type="button"
                onClick={() => void send()}
                disabled={sending || !selectedId}
                className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {sending ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                ارسال دعوت
              </button>
            </>
          )}
          {error && <p className="text-sm text-red-300">{error}</p>}
        </div>
      )}
    </section>
  );
}
