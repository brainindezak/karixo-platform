"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  MessageSquare,
  Star,
  Clock,
  ChevronLeft,
  Compass,
  FileText,
  Sparkles,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";
import {
  getCustomerRequestNextAction,
  isCustomerRequestOpen,
} from "@/core/client/customerRequestNextAction";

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
  created: { label: "ثبت شده", variant: "default" },
  waiting_for_offers: { label: "در انتظار پیشنهاد", variant: "warning" },
  offers_received: { label: "پیشنهاد جدید", variant: "info" },
  specialist_selected: { label: "متخصص انتخاب شد", variant: "accent" },
  waiting_payment: { label: "در انتظار پرداخت", variant: "warning" },
  payment_confirmed: { label: "پرداخت ثبت شد", variant: "success" },
  contact_unlocked: { label: "هماهنگی طبق قرارداد", variant: "success" },
  service_started: { label: "در حال انجام", variant: "info" },
  service_completed: { label: "منتظر تایید شما", variant: "warning" },
  customer_confirmed: { label: "تایید شد", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه", variant: "warning" },
  settled: { label: "تسویه شد", variant: "success" },
  disputed: { label: "در حال بررسی اختلاف", variant: "danger" },
  cancelled: { label: "لغو شد", variant: "danger" },
};

export default function ClientDashboard() {
  const router = useRouter();
  const session = useCurrentUser();
  const [requests, setRequests] = useState<Request[]>([]);
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [specialistsLoading, setSpecialistsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const handleLogout = () => {
    session.logout();
    router.push("/");
  };

  const loadRequests = () => {
    setLoadError(false);
    setLoading(true);
    fetch("/api/requests", { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setRequests(data.data.requests);
        else setLoadError(true);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    fetch("/api/requests", { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.success) setRequests(data.data.requests);
        else setLoadError(true);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    fetch("/api/explore/specialists?sort=rating")
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setSpecialists(d.data.items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setSpecialistsLoading(false);
      });

    fetch("/api/chat/conversations", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setConversations(d.data.slice(0, 4));
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const openRequests = requests.filter((r) => isCustomerRequestOpen(r.status));
  const attentionItems = openRequests
    .map((r) => ({ request: r, next: getCustomerRequestNextAction(r.status, r.id) }))
    .filter((item) => item.next?.attention)
    .slice(0, 3);
  const firstName = session.user?.firstName || "کارفرما";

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
            <span className="text-xs font-medium text-zinc-400">میز کار کارفرما</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/chat" onClick={playClickTick}>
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 flex-1 w-full min-w-0">
        {/* Welcome + Hero Card */}
        <div className="relative bg-gradient-to-l from-blue-950/40 via-zinc-900/80 to-zinc-950 border border-blue-500/30 rounded-3xl p-6 sm:p-8 overflow-hidden shadow-2xl">
          <div className="absolute top-0 right-0 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-2">
                <Sparkles size={12} />
                <span>مرکز کنترل و مدیریت پروژه‌ها</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                سلام، {firstName} گرامی 👋
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                سفارش‌های خود را پیگیری کنید، متخصصان برتر را انتخاب کنید و وضعیت مالی معامله را شفاف دنبال کنید.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              <Link href="/explore" onClick={playClickTick}>
                <Button size="lg" variant="secondary" className="w-full sm:w-auto text-xs font-bold rounded-2xl">
                  <Compass size={16} className="ml-1" />
                  کاوش در بازار
                </Button>
              </Link>
              <Link href="/client/create-request" onClick={playClickTick}>
                <Button size="lg" className="w-full sm:w-auto cta-shine bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-2xl shadow-lg shadow-blue-600/25">
                  <Plus size={16} className="ml-1" />
                  ثبت سفارش جدید
                </Button>
              </Link>
            </div>
          </div>

          {/* Quick Hub Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-zinc-800/80">
            <Link href="/client/requests" onClick={playClickTick} className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <FileText size={18} className="mx-auto text-blue-400 mb-1.5" />
              <div className="text-xs font-bold text-white">سفارش‌های من</div>
              <div className="text-[11px] text-zinc-400 mt-0.5">{requests.length.toLocaleString("fa-IR")} درخواست</div>
            </Link>
            <Link href="/chat" onClick={playClickTick} className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <MessageSquare size={18} className="mx-auto text-cyan-400 mb-1.5" />
              <div className="text-xs font-bold text-white">گفتگوها</div>
              <div className="text-[11px] text-zinc-400 mt-0.5">{conversations.length.toLocaleString("fa-IR")} فعال</div>
            </Link>
            <Link href="/client/payments" onClick={playClickTick} className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <CreditCard size={18} className="mx-auto text-emerald-400 mb-1.5" />
              <div className="text-xs font-bold text-white">تراکنش‌ها</div>
              <div className="text-[11px] text-zinc-400 mt-0.5">پرداخت و تسویه</div>
            </Link>
            <Link href="/client/favorites" onClick={playClickTick} className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 text-center hover:border-blue-500/40 transition-all card-lift">
              <Star size={18} className="mx-auto text-amber-400 mb-1.5" />
              <div className="text-xs font-bold text-white">نشان‌شده‌ها</div>
              <div className="text-[11px] text-zinc-400 mt-0.5">متخصصان منتخب</div>
            </Link>
          </div>
        </div>

        {/* Needs attention — only when the customer must act */}
        {!loading && !loadError && attentionItems.length > 0 && (
          <section>
            <h2 className="text-base font-bold text-white flex items-center gap-2 mb-4">
              <AlertCircle size={16} className="text-amber-400" />
              <span>نیازمند اقدام شما</span>
            </h2>
            <div className="space-y-3">
              {attentionItems.map(({ request: req, next }) => {
                if (!next) return null;
                const status = statusMap[req.status] || { label: req.status, variant: "default" as const };
                return (
                  <Link
                    key={req.id}
                    href={next.href}
                    onClick={playClickTick}
                    className="block bg-zinc-900/60 border border-amber-500/30 rounded-2xl p-4 sm:p-5 hover:border-amber-400/50 hover:bg-zinc-900/90 transition-all card-lift"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-sm text-white truncate">{req.title}</h3>
                        <div className="flex items-center gap-2 flex-wrap text-xs text-zinc-400 mt-1.5">
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          <span className="text-amber-300 font-bold">{next.label}</span>
                        </div>
                      </div>
                      <ChevronLeft size={16} className="text-zinc-500 shrink-0 mt-1" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Active Requests */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Clock size={16} className="text-blue-400" />
              <span>سفارش‌های جاری شما</span>
            </h2>
            <Link href="/client/requests" onClick={playClickTick} className="text-xs font-bold text-blue-400 hover:underline">
              مشاهده همه ←
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : loadError ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
              <EmptyState
                icon={<AlertCircle size={36} className="text-zinc-600" />}
                title="سفارش‌ها در دسترس نیستند"
                description="ارتباط با سرور برقرار نشد. دوباره تلاش کنید."
                action={
                  <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl mt-4" onClick={loadRequests}>
                    تلاش مجدد
                  </Button>
                }
              />
            </div>
          ) : openRequests.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
              <EmptyState
                icon={<FileText size={36} className="text-zinc-600" />}
                title="سفارش فعالی ندارید"
                description="نیاز خود را ثبت کنید تا متخصصان واجد شرایط به شما پیشنهاد ارسال کنند."
                action={
                  <div className="flex gap-2 justify-center mt-4">
                    <Link href="/client/create-request" onClick={playClickTick}>
                      <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">
                        ثبت سفارش جدید
                      </Button>
                    </Link>
                    <Link href="/explore" onClick={playClickTick}>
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
              {openRequests.slice(0, 5).map((req) => {
                const status = statusMap[req.status] || { label: req.status, variant: "default" as const };
                const next = getCustomerRequestNextAction(req.status, req.id);
                return (
                  <Link
                    key={req.id}
                    href={`/client/requests/${req.id}`}
                    onClick={playClickTick}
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
                        {next && (
                          <p className={`text-xs mt-2 ${next.attention ? "text-amber-300 font-bold" : "text-zinc-500"}`}>
                            قدم بعدی: {next.label}
                          </p>
                        )}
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
        {(specialistsLoading || specialists.length > 0) && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Star size={16} className="text-amber-400" />
                <span>متخصص‌های پیشنهادی با بالاترین امتیاز</span>
              </h2>
              <Link href="/specialists" onClick={playClickTick} className="text-xs font-bold text-blue-400 hover:underline">
                مشاهده همه متخصصین ←
              </Link>
            </div>
            {specialistsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <CardSkeleton key={i} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {specialists.slice(0, 4).map((sp) => (
                  <Link
                    key={sp.id}
                    href={`/specialists/${sp.id}`}
                    onClick={playClickTick}
                    className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 hover:border-blue-500/40 transition-all card-lift"
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                        {sp.name[0]}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white truncate">{sp.name}</div>
                        <div className="flex items-center gap-1 text-xs text-amber-400">
                          <Star size={11} className="fill-amber-400" />
                          {(sp.rating ?? 4.8).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}
                          <span className="text-emerald-400 mr-1">• تایید شده</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-zinc-400">
                      {sp.completedJobs.toLocaleString("fa-IR")} پروژه موفق
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
