"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  HelpCircle,
  MessageCircle,
  Plus,
  Mail,
  Bot,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { KarixoBrandLink } from "@/components/ui/KarixoLogo";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { TicketCategoryField, TicketPriorityField } from "@/components/tickets/TicketCategoryField";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { playClickTick } from "@/core/sound/soundEngine";
import {
  ticketCategory,
  ticketPriority,
  ticketStatus,
  validateTicketDraft,
} from "@/core/tickets/taxonomy";

interface Ticket {
  id: string;
  subject: string;
  status: string;
  statusLabel?: string;
  priority: string;
  priorityLabel?: string;
  category: string;
  categoryLabel?: string;
  categoryIcon?: string;
  createdAt: string;
  lastMessageAt?: string | null;
  lastReplyAt?: string | null;
  unread?: boolean;
  assignee?: { id: string; name: string | null } | null;
}

// Categories come from the shared taxonomy (`@/core/tickets/taxonomy`), so the
// public form, the API and the staff desks can never drift apart.

interface ChatMsg {
  id: string;
  sender: "user" | "agent";
  text: string;
  actions?: Array<{ label: string; href: string }>;
}

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    subject: "",
    description: "",
    category: "",
    priority: "",
    relatedRequestId: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const selectedCategory = form.category ? ticketCategory(form.category) : null;
  const { isAuthenticated, isLoading: sessionLoading } = useCurrentUser();
  const router = useRouter();

  // AI Live Concierge State
  const [aiMessages, setAiMessages] = useState<ChatMsg[]>([
    {
      id: "init",
      sender: "agent",
      text: "سلام! من پشتیبان هوشمند ۲۴ ساعته کاریکسو هستم 🤖\nمی‌توانم به سوالات شما درباره پرداخت و تسویه، عیب‌یابی فنی، برآورد قیمت یا راهنمای ثبت سفارش پاسخ دهم.",
      actions: [
        { label: "ثبت رایگان سفارش", href: "/client/create-request" },
        { label: "قوانین پرداخت و تسویه", href: "/terms#payments" },
      ],
    },
  ]);
  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const aiEndRef = useRef<HTMLDivElement>(null);

  const loadTickets = useCallback(async () => {
    try {
      const res = await fetch("/api/tickets", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setTickets(data.data || []);
    } catch {
      showToast("error", "خطا در دریافت تیکت‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTickets();
  }, [loadTickets]);

  const handleAiSend = async (customText?: string) => {
    const text = (customText || aiInput).trim();
    if (!text || aiLoading) return;

    playClickTick();
    setAiMessages((prev) => [...prev, { id: `u_${Date.now()}`, sender: "user", text }]);
    setAiInput("");
    setAiLoading(true);

    try {
      const res = await fetch("/api/agent/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAiMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            sender: "agent",
            text: data.data.reply,
            actions: data.data.suggestedActions,
          },
        ]);
      }
    } catch {
      setAiMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: "agent",
          text: "متاسفانه مشکلی در ارتباط با پشتیبان هوشمند رخ داد.",
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  // Opening the composer is a session action: `/api/tickets` needs a real
  // caller, so a guest is sent to the login screen (with a return path) instead
  // of filling the form and getting a 401 at the last step.
  const openTicketModal = () => {
    playClickTick();
    if (!sessionLoading && !isAuthenticated) {
      showToast("error", "برای ثبت تیکت رسمی ابتدا وارد حساب خود شوید");
      router.push("/login?next=/support" as never);
      return;
    }
    setModalOpen(true);
  };

  const create = async () => {
    // Validate with the SAME module the API uses. Before this, an empty
    // category was accepted here and silently stored as "other" — which is
    // exactly why the picker looked broken.
    const validated = validateTicketDraft({
      subject: form.subject,
      description: form.description,
      category: form.category,
      priority: form.priority || undefined,
      relatedRequestId: form.relatedRequestId,
    });

    if (!validated.ok) {
      setFormErrors(validated.errors);
      showToast("error", Object.values(validated.errors)[0] || "فرم را کامل کنید");
      return;
    }

    setFormErrors({});
    setCreating(true);
    playClickTick();
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: validated.draft.subject,
          description: validated.draft.description,
          category: validated.draft.category,
          priority: validated.draft.priority,
          relatedRequestId: validated.draft.relatedRequestId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "تیکت با موفقیت ثبت شد");
        setModalOpen(false);
        setForm({ subject: "", description: "", category: "", priority: "", relatedRequestId: "" });
        // Reload from the server so the new row carries the enriched fields
        // (assignment, SLA, labels) instead of an optimistic stub.
        await loadTickets();
      } else if (res.status === 401) {
        setModalOpen(false);
        showToast("error", "نشست شما منقضی شده است؛ لطفا دوباره وارد شوید");
        router.push("/login?next=/support" as never);
      } else {
        if (data?.details && typeof data.details === "object") setFormErrors(data.details);
        showToast("error", data.message || "خطا در ثبت تیکت");
      }
    } catch {
      showToast("error", "ارتباط با سرور برقرار نشد");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <KarixoBrandLink size={28} />
            <Link href="/" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>صفحه اصلی</span>
            </Link>
          </div>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <MessageCircle size={16} className="text-blue-400" />
            <span>مرکز پشتیبانی ۲۴ ساعته کاریکسو</span>
          </div>
          <Button
            size="sm"
            onClick={() => openTicketModal()}
            className="bg-accent hover:bg-accent-hover text-xs font-bold rounded-xl"
          >
            <Plus size={14} className="ml-1" />
            تیکت جدید
          </Button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8 flex-1 w-full">
        {/* 1. Live AI Support Concierge Card */}
        <div className="bg-gradient-to-br from-blue-950/40 via-zinc-900/90 to-zinc-950 border border-blue-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-zinc-800/80">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center">
                <Bot size={22} />
              </div>
              <div>
                <h2 className="font-bold text-base text-white flex items-center gap-2">
                  <span>گفتگوی زنده با پشتیبان هوشمند کاریکسو</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">پاسخگویی آنی، عیب‌یابی فنی و راهنمایی پرداخت و تسویه</p>
              </div>
            </div>
            <Badge variant="info" size="sm">ONLINE 24/7</Badge>
          </div>

          {/* AI Chat Box */}
          <div className="bg-zinc-950/80 border border-zinc-800/90 rounded-2xl p-4 h-64 overflow-y-auto space-y-3 mb-4">
            {aiMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl p-3.5 text-xs sm:text-[13px] leading-relaxed ${
                    msg.sender === "user"
                      ? "bg-accent text-white rounded-tl-sm font-medium"
                      : "bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-tr-sm"
                  }`}
                >
                  <p className="whitespace-pre-line leading-6">{msg.text}</p>
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-zinc-800 flex flex-wrap gap-1.5">
                      {msg.actions.map((act) => (
                        <Link
                          key={act.href}
                          href={act.href}
                          onClick={playClickTick}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs font-bold hover:bg-blue-500/25 transition-all"
                        >
                          <span>{act.label}</span>
                          <ArrowRight size={11} className="rotate-180" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {aiLoading && (
              <div className="flex justify-start">
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-2 text-xs text-zinc-400 flex items-center gap-2">
                  <span>در حال تحلیل و نگارش پاسخ...</span>
                </div>
              </div>
            )}
            <div ref={aiEndRef} />
          </div>

          {/* AI Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAiSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="سوال یا مشکل خود را مطرح کنید (مثلاً: پکیج روشن نمیشه، چطور ثبت سفارش کنم؟)..."
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-colors"
            aria-label="سوال یا مشکل خود را مطرح کنید (مثلاً: پکیج روشن نمیشه، چطور ثبت سفارش کنم؟)" />
            <Button type="submit" size="md" disabled={!aiInput.trim() || aiLoading} className="cta-shine bg-accent hover:bg-accent-hover font-bold rounded-2xl px-5">
              <Send size={15} className="ml-1" />
              ارسال
            </Button>
          </form>
        </div>

        {/* 2. Direct Channels */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <a href="mailto:support@karixo.ir" className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift block">
            <Mail size={22} className="text-emerald-400 mb-3" />
            <h3 className="font-bold text-sm text-white mb-1">مکاتبه رسمی ایمیل</h3>
            <p className="text-xs text-zinc-400" dir="ltr">support@karixo.ir</p>
          </a>
          <Link href="/faq" onClick={playClickTick} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift block">
            <HelpCircle size={22} className="text-amber-400 mb-3" />
            <h3 className="font-bold text-sm text-white mb-1">سوالات متداول (FAQ)</h3>
            <p className="text-xs text-zinc-400">پاسخ به سوالات پرتکرار کاربران</p>
          </Link>
          <Link href="/contact" onClick={playClickTick} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift block">
            <MessageCircle size={22} className="text-blue-400 mb-3" />
            <h3 className="font-bold text-sm text-white mb-1">تماس و ارتباط با ما</h3>
            <p className="text-xs text-zinc-400">ارسال پیام مستقیم به تیم پشتیبانی</p>
          </Link>
        </div>

        {/* 3. Formal Support Tickets List */}
        <div>
          <h2 className="font-bold text-base text-white mb-4 flex items-center gap-2">
            <MessageCircle size={18} className="text-blue-400" />
            <span>تیکت‌های رسمی ثبت‌شده شما</span>
          </h2>

          {loading ? (
            <div className="text-center text-xs text-zinc-500 py-6">در حال بارگذاری تیکت‌ها...</div>
          ) : tickets.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
              <EmptyState
                icon="🎫"
                title="تیکت فعالی ندارید"
                description="در صورت نیاز به پیگیری رسمی توسط کارشناسان، تیکت جدید ثبت کنید."
                action={<Button size="sm" onClick={() => openTicketModal()} className="bg-accent hover:bg-accent-hover text-xs font-bold rounded-xl mt-3">ایجاد تیکت جدید</Button>}
              />
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => {
                const status = ticketStatus(t.status);
                const category = ticketCategory(t.category);
                const priority = ticketPriority(t.priority);
                return (
                  <Link
                    key={t.id}
                    href={`/support/${t.id}`}
                    onClick={playClickTick}
                    className="block bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 hover:border-blue-500/40 transition-all card-lift"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          <Badge variant={status.tone} size="sm">
                            {t.statusLabel || status.customerLabel}
                          </Badge>
                          <Badge variant={priority.tone} size="sm">
                            {t.priorityLabel || priority.label}
                          </Badge>
                          <span className="text-[11px] text-zinc-400">
                            <span aria-hidden="true">{t.categoryIcon || category.icon}</span>{" "}
                            {t.categoryLabel || category.label}
                          </span>
                          {t.unread && (
                            <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                              پاسخ جدید
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-sm text-white truncate">{t.subject}</h3>
                        <p className="text-xs text-zinc-400 mt-1">
                          {formatJalaliDate(t.createdAt)}
                          {t.assignee?.name ? ` · کارشناس: ${t.assignee.name}` : " · در صف بررسی"}
                        </p>
                      </div>
                      <ArrowRight size={16} className="shrink-0 rotate-180 text-zinc-500" aria-hidden="true" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* New Ticket Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="ایجاد تیکت رسمی پشتیبانی"
        size="md"
      >
        <div className="space-y-4 py-2">
          <Input
            label="موضوع تیکت"
            value={form.subject}
            onChange={(e) => {
              setForm({ ...form, subject: e.target.value });
              if (formErrors.subject) setFormErrors({ ...formErrors, subject: "" });
            }}
            placeholder="عنوان درخواست..."
            required
            error={formErrors.subject}
            className="bg-zinc-950"
          />

          {/* Category: always-visible radio cards fed by the shared taxonomy.
              Rendered inline (not as a floating dropdown) so the choice can
              never be lost to an overlay inside this modal. */}
          <TicketCategoryField
            value={form.category}
            onChange={(category) => {
              setForm({ ...form, category: category.id, priority: "" });
              if (formErrors.category) setFormErrors({ ...formErrors, category: "" });
            }}
            error={formErrors.category}
          />

          {selectedCategory?.hint && (
            <p className="rounded-xl border border-blue-500/25 bg-blue-500/10 px-3 py-2 text-[11px] leading-relaxed text-blue-200">
              {selectedCategory.hint}
            </p>
          )}

          {selectedCategory?.requiresRequest && (
            <Input
              label="شناسه سفارش مرتبط"
              value={form.relatedRequestId}
              onChange={(e) => {
                setForm({ ...form, relatedRequestId: e.target.value });
                if (formErrors.relatedRequestId) setFormErrors({ ...formErrors, relatedRequestId: "" });
              }}
              placeholder="مثلاً req_1234..."
              required
              dir="ltr"
              error={formErrors.relatedRequestId}
              className="bg-zinc-950"
            />
          )}

          <TicketPriorityField
            value={form.priority}
            fallback={selectedCategory ? selectedCategory.defaultPriority : "normal"}
            maxPriority={selectedCategory?.maxUserPriority}
            onChange={(priority) => setForm({ ...form, priority })}
          />

          <Textarea
            label="شرح کامل مشکل یا درخواست"
            value={form.description}
            onChange={(e) => {
              setForm({ ...form, description: e.target.value });
              if (formErrors.description) setFormErrors({ ...formErrors, description: "" });
            }}
            rows={5}
            placeholder="شرح جزئیات..."
            required
            error={formErrors.description}
            className="bg-zinc-950"
          />

          <p className="text-[11px] leading-relaxed text-zinc-500">
            تیکت شما به‌صورت خودکار به کارشناس کم‌بارتر ارجاع می‌شود و مهلت پاسخ بر اساس اولویت
            محاسبه می‌گردد.
          </p>

          <div className="flex gap-2 pt-1">
            <Button
              className="flex-1 bg-accent hover:bg-accent-hover font-bold rounded-xl text-xs"
              onClick={create}
              loading={creating}
            >
              ثبت و ارسال تیکت
            </Button>
            <Button
              variant="outline"
              className="border-zinc-800 text-xs rounded-xl"
              onClick={() => setModalOpen(false)}
            >
              انصراف
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
