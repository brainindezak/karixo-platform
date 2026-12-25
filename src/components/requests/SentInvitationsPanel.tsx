"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Mail, Undo2 } from "lucide-react";
import { authHeaders } from "@/components/auth/session";

type SentInvitation = {
  id: string;
  specialistId: string;
  specialistName: string;
  status: string;
  createdAt: string;
};

const STATUS_LABEL: Record<string, string> = {
  pending: "در انتظار بررسی متخصص",
  viewed: "مشاهده شده",
  declined: "رد شده",
  expired: "منقضی",
  withdrawn: "پس گرفته شده",
  closed_after_acceptance: "بسته شده (پذیرش انجام شد)",
};

/** Customer-side management of invitations sent for one request (v2). */
export function SentInvitationsPanel({ requestId }: { requestId: string }) {
  const [invitations, setInvitations] = useState<SentInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/requests/${encodeURIComponent(requestId)}/invitations`, {
        headers: { ...authHeaders() },
      });
      const data = await res.json().catch(() => null);
      if (res.status === 404) {
        // Not the owner (e.g. staff preview) — panel simply stays hidden.
        setInvitations([]);
        return;
      }
      if (!res.ok || !data?.success) {
        setError(data?.message || "خطا در دریافت دعوت‌ها");
        return;
      }
      setInvitations(Array.isArray(data.data) ? data.data : []);
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
  useEffect(() => { void load(); }, [load]);

  const withdraw = async (invitation: SentInvitation) => {
    setBusyId(invitation.id);
    setError(null);
    try {
      const res = await fetch(`/api/requests/${encodeURIComponent(requestId)}/invitations`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ invitationId: invitation.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.message || "پس‌گرفتن دعوت ناموفق بود");
        return;
      }
      await load();
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setBusyId(null);
    }
  };

  if (loading || invitations.length === 0) return null;

  return (
    <section className="surface-card space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold">
        <Mail size={18} />
        دعوت‌های ارسالی
      </h2>
      {error && <p className="text-sm text-red-300">{error}</p>}
      <ul className="space-y-2 text-sm">
        {invitations.map((invitation) => {
          const live = invitation.status === "pending" || invitation.status === "viewed";
          return (
            <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
              <span>
                <span className="font-bold">{invitation.specialistName}</span>
                <span className="text-text-secondary"> — {STATUS_LABEL[invitation.status] ?? invitation.status}</span>
              </span>
              {live && (
                <button
                  type="button"
                  onClick={() => void withdraw(invitation)}
                  disabled={busyId === invitation.id}
                  className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-text-secondary disabled:opacity-60"
                >
                  {busyId === invitation.id ? <Loader2 className="animate-spin" size={14} /> : <Undo2 size={14} />}
                  پس‌گرفتن دعوت
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs leading-6 text-text-secondary">
        برای دعوت متخصص دیگر، از پروفایل عمومی او در بخش جست‌وجوی متخصصان دکمه «درخواست پیشنهاد از این متخصص» را بزنید.
      </p>
    </section>
  );
}
