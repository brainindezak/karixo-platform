"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Briefcase, Eye, Loader2, Mail, XCircle } from "lucide-react";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";

type Invitation = {
  id: string;
  status: string;
  note: string | null;
  expiresAt: string | null;
  createdAt: string | null;
  myOfferId: string | null;
  request: {
    id: string;
    title: string | null;
    description: string | null;
    categoryId: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    isUrgent: boolean;
    status: string;
    visibility: string | null;
    customerFirstName: string | null;
    customerLastName: string | null;
  };
};

const STATUS_LABEL: Record<string, string> = {
  pending: "در انتظار بررسی",
  viewed: "مشاهده شده",
  declined: "رد شده",
  expired: "منقضی",
  withdrawn: "پس گرفته شده",
  closed_after_acceptance: "بسته شده (پذیرش انجام شد)",
};

function budgetLabel(invitation: Invitation): string | null {
  const { budgetMin, budgetMax } = invitation.request;
  if (budgetMin == null && budgetMax == null) return null;
  const fa = (n: number) => n.toLocaleString("fa-IR");
  if (budgetMin != null && budgetMax != null) return `${fa(budgetMin)} تا ${fa(budgetMax)} تومان`;
  if (budgetMax != null) return `تا ${fa(budgetMax)} تومان`;
  return `از ${fa(budgetMin!)} تومان`;
}

export default function SpecialistInvitationsPage() {
  const router = useRouter();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/specialists/me/invitations", { headers: { ...authHeaders() } });
      const data = await res.json().catch(() => null);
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
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
  useEffect(() => { void load(); }, [load]);

  const respond = async (invitation: Invitation, action: "viewed" | "declined") => {
    setBusyId(invitation.id);
    setError(null);
    try {
      const res = await fetch("/api/specialists/me/invitations/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ invitationId: invitation.id, action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.message || "ثبت پاسخ ناموفق بود");
        return;
      }
      if (action === "viewed") {
        router.push(`/specialist/opportunities/${invitation.request.id}`);
        return;
      }
      await load();
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppPage>
      <PageHeader
        title="دعوت‌های مستقیم"
        description="مشتریان پس از جست‌وجوی متخصصان شما را برای پروژه‌های مشخص دعوت می‌کنند. دعوت تعهد مالی ندارد؛ پس از ثبت پیشنهاد واقعی، مشتری پیشنهادها را بررسی و انتخاب می‌کند."
      />

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-text-secondary">
          <Loader2 className="animate-spin" size={20} />
          <span>در حال بارگذاری…</span>
        </div>
      ) : invitations.length === 0 ? (
        <div className="surface-card p-6 text-center text-sm text-text-secondary">
          <Mail className="mx-auto mb-3" size={28} />
          <p>دعوت مستقیمی دریافت نکرده‌اید.</p>
          <p className="mt-2">
            فرصت‌های عمومی بازار در بخش{" "}
            <Link href="/specialist/opportunities" className="text-accent hover:underline">فرصت‌های کاری</Link>{" "}
            قابل مشاهده‌اند.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {invitations.map((invitation) => {
            const live = invitation.status === "pending" || invitation.status === "viewed";
            const budget = budgetLabel(invitation);
            const customerName = [invitation.request.customerFirstName, invitation.request.customerLastName]
              .filter(Boolean)
              .join(" ");
            return (
              <section key={invitation.id} className="surface-card space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold">{invitation.request.title || "درخواست بدون عنوان"}</h2>
                  <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-bold text-text-secondary">
                    {STATUS_LABEL[invitation.status] ?? invitation.status}
                  </span>
                </div>
                {invitation.request.description && (
                  <p className="line-clamp-3 text-sm text-text-secondary">{invitation.request.description}</p>
                )}
                <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  {customerName && (
                    <div>
                      <dt className="text-text-secondary">مشتری</dt>
                      <dd>{customerName}</dd>
                    </div>
                  )}
                  {budget && (
                    <div>
                      <dt className="text-text-secondary">بودجه اعلامی</dt>
                      <dd>{budget}</dd>
                    </div>
                  )}
                  {invitation.createdAt && (
                    <div>
                      <dt className="text-text-secondary">تاریخ دعوت</dt>
                      <dd>{formatJalaliDate(invitation.createdAt)}</dd>
                    </div>
                  )}
                  {invitation.expiresAt && (
                    <div>
                      <dt className="text-text-secondary">مهلت دعوت</dt>
                      <dd>{formatJalaliDate(invitation.expiresAt)}</dd>
                    </div>
                  )}
                </dl>
                {invitation.note && (
                  <p className="rounded-lg bg-white/5 p-3 text-sm">یادداشت مشتری: {invitation.note}</p>
                )}
                {invitation.myOfferId ? (
                  <p className="flex items-center gap-2 text-sm text-green-300">
                    <Briefcase size={16} />
                    پیشنهاد شما برای این درخواست ثبت شده است.{" "}
                    <Link href="/specialist/offers" className="text-accent hover:underline">مشاهده پیشنهادها</Link>
                  </p>
                ) : live ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void respond(invitation, "viewed")}
                      disabled={busyId === invitation.id}
                      className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {busyId === invitation.id ? <Loader2 className="animate-spin" size={16} /> : <Eye size={16} />}
                      مشاهده و ثبت پیشنهاد
                    </button>
                    <button
                      type="button"
                      onClick={() => void respond(invitation, "declined")}
                      disabled={busyId === invitation.id}
                      className="flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-text-secondary disabled:opacity-60"
                    >
                      <XCircle size={16} />
                      رد دعوت
                    </button>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </AppPage>
  );
}
