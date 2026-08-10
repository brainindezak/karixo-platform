"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  MessageSquare,
  Star,
  Clock,
  CheckCircle,
  ChevronLeft,
  Search,
  MapPin,
  Compass,
  FileText,
  ArrowLeft,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime } from "@/core/utils/jalali";

interface Request {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  status: string;
  offerCount: number;
  isUrgent: boolean;
  createdAt: string;
  budgetMin: number;
  budgetMax: number;
  selectedSpecialistId?: string;
}

interface Specialist {
  id: string;
  name: string;
  rating: number | null;
  completedJobs: number;
  trustScore: number;
  skills: string[];
  bio: string | null;
}

interface Conversation {
  id: string;
  participantName: string;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

const statusMap: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" | "accent" }> = {
  created: { label: "ایجاد شده", variant: "default" },
  waiting_for_offers: { label: "در انتظار پیشنهاد", variant: "warning" },
  offers_received: { label: "دریافت پیشنهاد", variant: "info" },
  specialist_selected: { label: "متخصص انتخاب شد", variant: "accent" },
  waiting_payment: { label: "در انتظار پرداخت", variant: "warning" },
  payment_confirmed: { label: "پرداخت تایید شد", variant: "success" },
  contact_unlocked: { label: "اطلاعات تماس آزاد", variant: "success" },
  service_started: { label: "خدمات آغاز شد", variant: "info" },
  service_completed: { label: "خدمات تکمیل شد", variant: "success" },
  customer_confirmed: { label: "تایید نهایی مشتری", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه", variant: "warning" },
  settled: { label: "تسویه شد", variant: "success" },
  disputed: { label: "مورد اختلاف", variant: "danger" },
  cancelled: { label: "لغو شد", variant: "danger" },
};

// Shared refund status badge (statuses from the refunds table).
const REFUND_STATUS_META: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  requested: { label: "در انتظار بررسی", variant: "warning" },
  under_review: { label: "در حال بررسی", variant: "warning" },
  approved: { label: "تایید شده", variant: "info" },
  rejected: { label: "رد شده", variant: "danger" },
  completed: { label: "بازگشت وجه انجام شد", variant: "success" },
};

function RefundBadge({ status }: { status: string }) {
  const meta = REFUND_STATUS_META[status] || { label: status, variant: "default" as const };
  return <Badge variant={meta.variant} size="sm">{meta.label}</Badge>;
}

export default function ClientDashboard() {
  const router = useRouter();
  const session = useCurrentUser();
  const [requests, setRequests] = useState<Request[]>([]);
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  // M14: refunds are PostgreSQL-backed (GET /api/refunds) — no localStorage.
  const [refunds, setRefunds] = useState<Array<{ id: string; requestId: string; reason: string; status: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  const handleLogout = () => {
    session.logout();
    // Mission rule: logout always lands on the public landing page.
    router.push("/");
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/requests", { headers: authHeaders() });
        const data = await res.json();
        if (active && data.success) setRequests(data.data.requests);
      } catch {
        /* silent */
      } finally {
        if (active) setLoading(false);
      }
    })();

    // Recommended specialists (marketplace data).
    fetch("/api/explore/specialists?sort=rating")
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setSpecialists(d.data.items);
      })
      .catch(() => undefined);

    // Recent conversations.
    fetch("/api/chat/conversations", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setConversations(d.data.slice(0, 4));
      })
      .catch(() => undefined);

    // Refund requests (PostgreSQL — the single source of truth).
    fetch("/api/refunds", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setRefunds(d.data || []);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const activeRequests = requests
    .filter((r) => !["settled", "cancelled", "disputed"].includes(r.status))
    .slice(0, 5);
  const firstName = session.user?.firstName || "کاربر";

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-accent text-xl font-black">کاریکسو</Link>
            <span className="text-text-faint">|</span>
            <span className="text-sm text-text-secondary">داشبورد مشتری</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/chat">
              <Button variant="ghost" size="sm">
                <MessageSquare size={18} aria-hidden="true" />
                پیام‌ها
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              خروج
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Welcome + Main Actions */}
        <div className="bg-gradient-to-br from-accent/15 to-accent/5 border border-accent/20 rounded-3xl p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black mb-2">
                سلام، {firstName} 👋
              </h1>
              <p className="text-sm text-text-secondary">
                در بازار کاریکسو بگردید، درخواست بدهید و پروژه‌هایتان را مدیریت کنید
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Link href="/explore">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                  <Compass size={18} aria-hidden="true" />
                  ورود به بازار خدمات
                </Button>
              </Link>
              <Link href="/client/create-request">
                <Button size="lg" className="w-full sm:w-auto">
                  <Plus size={18} aria-hidden="true" />
                  درخواست جدید
                </Button>
              </Link>
            </div>
          </div>

          {/* Quick actions row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            <Link href="/client/requests" className="bg-bg/60 border border-border rounded-2xl p-4 text-center hover:border-border-light transition-all">
              <FileText size={20} className="mx-auto text-accent mb-2" aria-hidden="true" />
              <div className="text-sm font-medium">درخواست‌های من</div>
            </Link>
            <Link href="/chat" className="bg-bg/60 border border-border rounded-2xl p-4 text-center hover:border-border-light transition-all">
              <MessageSquare size={20} className="mx-auto text-accent mb-2" aria-hidden="true" />
              <div className="text-sm font-medium">گفتگوها</div>
            </Link>
            <Link href="/client/payments" className="bg-bg/60 border border-border rounded-2xl p-4 text-center hover:border-border-light transition-all">
              <CheckCircle size={20} className="mx-auto text-success mb-2" aria-hidden="true" />
              <div className="text-sm font-medium">پرداخت‌ها</div>
            </Link>
            <Link href="/client/favorites" className="bg-bg/60 border border-border rounded-2xl p-4 text-center hover:border-border-light transition-all">
              <Star size={20} className="mx-auto text-warning mb-2" aria-hidden="true" />
              <div className="text-sm font-medium">ذخیره‌شده‌ها</div>
            </Link>
          </div>
        </div>

        {/* Active Requests */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Clock size={18} className="text-accent" aria-hidden="true" />
              درخواست‌های فعال
            </h2>
            <Link href="/client/requests" className="text-sm text-accent hover:underline">
              همه درخواست‌ها ←
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : activeRequests.length === 0 ? (
            <div className="bg-surface border border-border rounded-3xl">
              <EmptyState
                icon={<FileText size={40} />}
                title="درخواست فعالی ندارید"
                description="اولین درخواست خود را ثبت کنید یا در بازار خدمات بگردید"
                action={
                  <div className="flex gap-2">
                    <Link href="/client/create-request">
                      <Button>ثبت درخواست</Button>
                    </Link>
                    <Link href="/explore">
                      <Button variant="outline">ورود به بازار</Button>
                    </Link>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {activeRequests.map((req) => {
                const status = statusMap[req.status] || { label: req.status, variant: "default" as const };
                return (
                  <Link
                    key={req.id}
                    href={`/client/requests/${req.id}`}
                    className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all card-lift"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1.5">
                          <h3 className="font-bold">{req.title}</h3>
                          {req.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-xs text-text-muted">
                          {req.categoryName && <Badge variant="info" size="sm">{req.categoryName}</Badge>}
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          <span>{req.offerCount.toLocaleString("fa-IR")} پیشنهاد</span>
                          <span>{formatRelativeTime(req.createdAt)}</span>
                          {req.budgetMin != null && (
                            <span>
                              {req.budgetMin.toLocaleString("fa-IR")} - {req.budgetMax?.toLocaleString("fa-IR")} تومان
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronLeft size={18} className="text-text-faint shrink-0 mt-1" aria-hidden="true" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Recommended Specialists */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Sparkles size={18} className="text-warning" aria-hidden="true" />
              متخصص‌های پیشنهادی
            </h2>
            <Link href="/explore" className="text-sm text-accent hover:underline">
              مشاهده همه ←
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {specialists.slice(0, 4).map((sp) => (
              <Link
                key={sp.id}
                href={`/specialists/${sp.id}`}
                className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all card-lift"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold shrink-0">
                    {sp.name[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{sp.name}</div>
                    <div className="flex items-center gap-1 text-xs text-text-muted">
                      <Star size={11} className="fill-warning text-warning" aria-hidden="true" />
                      {(sp.rating ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}
                      <span className="text-success">• {sp.trustScore} اعتماد</span>
                    </div>
                  </div>
                </div>
                {sp.skills.slice(0, 2).map((skill) => (
                  <span key={skill} className="inline-block text-[11px] bg-bg border border-border rounded-full px-2 py-0.5 ml-1 mb-1 text-text-secondary">
                    {skill}
                  </span>
                ))}
                <div className="text-xs text-text-muted mt-2">{sp.completedJobs.toLocaleString("fa-IR")} پروژه موفق</div>
              </Link>
            ))}
          </div>
        </section>

        {/* Recent Conversations */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <MessageSquare size={18} className="text-accent" aria-hidden="true" />
              گفتگوهای اخیر
            </h2>
            <Link href="/chat" className="text-sm text-accent hover:underline">
              همه گفتگوها ←
            </Link>
          </div>
          {conversations.length === 0 ? (
            <div className="bg-surface border border-border rounded-3xl">
              <EmptyState icon={<MessageSquare size={40} />} title="گفتگویی ندارید" description="پس از انتخاب متخصص، گفتگو فعال می‌شود" />
            </div>
          ) : (
            <div className="space-y-2">
              {conversations.map((conv) => (
                <Link
                  key={conv.id}
                  href="/chat"
                  className="flex items-center gap-3 bg-surface border border-border rounded-2xl p-4 hover:border-border-light transition-all"
                >
                  <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold shrink-0">
                    {conv.participantName[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{conv.participantName}</div>
                    <div className="text-xs text-text-muted truncate">{conv.lastMessagePreview || "—"}</div>
                  </div>
                  <div className="text-left shrink-0">
                    {conv.unreadCount > 0 && (
                      <span className="inline-flex min-w-[20px] h-5 px-1.5 rounded-full bg-danger text-white text-[10px] font-bold items-center justify-center">
                        {conv.unreadCount.toLocaleString("fa-IR")}
                      </span>
                    )}
                    {conv.lastMessageAt && (
                      <div className="text-[10px] text-text-faint mt-1">{formatRelativeTime(conv.lastMessageAt)}</div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Refund Requests */}
        {refunds.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Clock size={18} className="text-warning" aria-hidden="true" />
                درخواست‌های بازگشت وجه
              </h2>
            </div>
            <div className="space-y-2">
              {refunds.slice(0, 3).map((rf) => (
                <div key={rf.id} className="bg-surface border border-border rounded-2xl p-4 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <Link href={`/client/requests/${rf.requestId}`} className="font-medium text-sm hover:text-accent">
                      درخواست بازگشت وجه — {rf.requestId}
                    </Link>
                    <div className="text-xs text-text-muted truncate mt-0.5">{rf.reason}</div>
                    <div className="text-[10px] text-text-faint mt-1">{formatRelativeTime(rf.createdAt)}</div>
                  </div>
                  <RefundBadge status={rf.status} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Suggested Services */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Search size={18} className="text-accent" aria-hidden="true" />
              خدمات محبوب
            </h2>
            <Link href="/services" className="text-sm text-accent hover:underline">
              همه خدمات ←
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              { icon: "🔧", name: "تعمیرات", href: "/services/facilities" },
              { icon: "🧹", name: "نظافت", href: "/services/cleaning" },
              { icon: "📱", name: "دیجیتال", href: "/services/digital" },
              { icon: "🖌", name: "نقاشی", href: "/services/building-repair" },
              { icon: "🚚", name: "حمل و نقل", href: "/services/logistics" },
              { icon: "📚", name: "آموزش", href: "/services/education" },
            ].map((s) => (
              <Link
                key={s.name}
                href={s.href}
                className="bg-surface border border-border rounded-2xl p-4 text-center hover:border-border-light transition-all"
              >
                <span className="text-2xl block mb-2" aria-hidden="true">{s.icon}</span>
                <span className="text-xs font-medium">{s.name}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
