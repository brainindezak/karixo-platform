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
  Compass,
  FileText,
  Sparkles,
  ShieldCheck,
  CreditCard,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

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
  const [refunds, setRefunds] = useState<Array<{ id: string; requestId: string; reason: string; status: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  const handleLogout = () => {
    session.logout();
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

    fetch("/api/explore/specialists?sort=rating")
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setSpecialists(d.data.items);
      })
      .catch(() => undefined);

    fetch("/api/chat/conversations", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setConversations(d.data.slice(0, 4));
      })
      .catch(() => undefined);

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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-white text-lg font-black tracking-tight flex items-center gap-2">
              <span className="text-blue-500">✦</span>
              کاریکسو
            </Link>
            <span className="text-zinc-700">|</span>
            <span className="text-xs font-mono text-zinc-400">میز کار کارفرما</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/chat">
              <Button variant="ghost" size="sm" className="text-xs text-zinc-300 hover:text-white">
                <MessageSquare size={15} className="ml-1" />
                پیام‌ها
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-xs text-red-400 hover:bg-red-500/10">
              خروج
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 flex-1 w-full">
        {/* Welcome + Hero Card */}
        <div className="relative bg-gradient-to-l from-blue-950/40 via-zinc-900/80 to-zinc-950 border border-blue-500/30 rounded-3xl p-6 sm:p-8 overflow-hidden shadow-2xl">
          <div className="absolute top-0 right-0 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-mono text-blue-400 mb-2">
                <Sparkles size={12} />
                <span>CLIENT CONTROL CENTER</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                سلام، {firstName} گرامی 👋
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                سفارش‌های خود را پیگیری کنید، متخصصان برتر را انتخاب کنید و پروژه‌ها را با ضمانت امانت مالی انجام دهید.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              <Link href="/explore">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto text-xs font-bold rounded-2xl">
                  <Compass size={16} className="ml-1" />
                  کاوش در بازار
                </Button>
              </Link>
              <Link href="/client/create-request">
                <Button size="lg" className="w-full sm:w-auto cta-shine bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-2xl shadow-lg shadow-blue-600/25">
                  <Plus size={16} className="ml-1" />
                  ثبت سفارش جدید
                </Button>
              </Link>
            </div>
          </div>

          {/* Quick Hub Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-zinc-800/80">
            <Link href="/client/requests" className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <FileText size={18} className="mx-auto text-blue-400 mb-1.5" />
              <div className="text-xs font-bold text-white">سفارش‌های من</div>
              <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">{requests.length} درخواست</div>
            </Link>
            <Link href="/chat" className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <MessageSquare size={18} className="mx-auto text-cyan-400 mb-1.5" />
              <div className="text-xs font-bold text-white">گفتگوها</div>
              <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">{conversations.length} فعال</div>
            </Link>
            <Link href="/client/payments" className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <ShieldCheck size={18} className="mx-auto text-emerald-400 mb-1.5" />
              <div className="text-xs font-bold text-white">پرداخت‌های امن</div>
              <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">صندوق Escrow</div>
            </Link>
            <Link href="/client/favorites" className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <Star size={18} className="mx-auto text-amber-400 mb-1.5" />
              <div className="text-xs font-bold text-white">نشان‌شده‌ها</div>
              <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">متخصصان برتر</div>
            </Link>
          </div>
        </div>

        {/* Active Requests */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Clock size={16} className="text-blue-400" />
              <span>سفارش‌های جاری شما</span>
            </h2>
            <Link href="/client/requests" className="text-xs font-mono text-blue-400 hover:underline">
              مشاهده همه ←
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : activeRequests.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
              <EmptyState
                icon={<FileText size={36} className="text-zinc-600" />}
                title="سفارش فعالی ندارید"
                description="نیاز خود را ثبت کنید تا متخصصان واجد شرایط به شما پیشنهاد ارسال کنند."
                action={
                  <div className="flex gap-2 justify-center mt-4">
                    <Link href="/client/create-request">
                      <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">
                        ثبت سفارش جدید
                      </Button>
                    </Link>
                    <Link href="/explore">
                      <Button variant="outline" className="border-zinc-700 text-xs rounded-xl">
                        کاوش در بازار
                      </Button>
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
                    className="block bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 hover:border-blue-500/40 hover:bg-zinc-900/90 transition-all card-lift"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1.5">
                          <h3 className="font-bold text-sm text-white">{req.title}</h3>
                          {req.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-400">
                          {req.categoryName && <Badge variant="info" size="sm">{req.categoryName}</Badge>}
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          <span>{req.offerCount.toLocaleString("fa-IR")} پیشنهاد</span>
                          <span>{formatRelativeTime(req.createdAt)}</span>
                        </div>
                      </div>
                      <ChevronLeft size={16} className="text-zinc-500 shrink-0 mt-1" />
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
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Star size={16} className="text-amber-400" />
              <span>متخصص‌های پیشنهادی با بالاترین امتیاز</span>
            </h2>
            <Link href="/explore" className="text-xs font-mono text-blue-400 hover:underline">
              مشاهده همه در بازار ←
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {specialists.slice(0, 4).map((sp) => (
              <Link
                key={sp.id}
                href={`/specialists/${sp.id}`}
                className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 hover:border-blue-500/40 transition-all card-lift"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                    {sp.name[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{sp.name}</div>
                    <div className="flex items-center gap-1 text-xs text-amber-400 font-mono">
                      <Star size={11} className="fill-amber-400" />
                      {(sp.rating ?? 4.8).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}
                      <span className="text-emerald-400 mr-1">• تایید شده</span>
                    </div>
                  </div>
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  {sp.completedJobs.toLocaleString("fa-IR")} پروژه موفق
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
