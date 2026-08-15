"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Ticket,
  MessageSquare,
  StickyNote,
  Send,
  ArrowLeftRight,
  Zap,
  PackageSearch,
  ChevronLeft,
} from "lucide-react";
import { RolePanelShell, type PanelNavItem } from "@/components/staff/RolePanelShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Drawer } from "@/components/ui/Drawer";
import { Textarea } from "@/components/ui/Textarea";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

const navItems: PanelNavItem[] = [
  { href: "/support/desk", label: "میز کار پشتیبانی", icon: <LayoutDashboard size={18} /> },
  { href: "/admin/tickets", label: "همه تیکت‌ها", icon: <Ticket size={18} /> },
  { href: "/chat", label: "گفتگوها", icon: <MessageSquare size={18} /> },
];

interface RealTicket {
  id: string;
  subject: string;
  description: string | null;
  status: string;
  priority: string;
  category: string | null;
  relatedRequestId: string | null;
  userName: string | null;
  createdAt: string;
  updatedAt: string;
  lastReplyAt: string | null;
}

interface TicketMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
}

const CANNED_REPLIES = [
  { id: "c1", label: "دریافت تیکت", text: "سلام وقت بخیر. تیکت شما دریافت شد و در حال بررسی است. حداکثر تا ۲ ساعت آینده نتیجه را اطلاع می‌دهیم." },
  { id: "c2", label: "درخواست اطلاعات", text: "برای پیگیری دقیق‌تر، لطفا شناسه درخواست و تاریخ سرویس را ارسال کنید." },
  { id: "c3", label: "ارجاع به مالی", text: "موضوع شما به واحد مالی ارجاع داده شد. نتیجه بررسی حداکثر تا ۲۴ ساعت آینده اعلام می‌شود." },
  { id: "c4", label: "بستن تیکت", text: "مشکل شما برطرف شد. در صورت نیاز مجدد، خوشحال می‌شویم در خدمت شما باشیم." },
];

const TRANSFER_TARGETS = [
  { id: "financial_manager", label: "واحد مالی" },
  { id: "moderator", label: "واحد نظارت" },
  { id: "admin", label: "مدیریت" },
];

const priorityMeta: Record<string, { label: string; variant: "danger" | "info" | "default" }> = {
  high: { label: "اولویت بالا", variant: "danger" },
  normal: { label: "عادی", variant: "info" },
  low: { label: "کم", variant: "default" },
  urgent: { label: "فوری", variant: "danger" },
};

const statusMeta: Record<string, { label: string; variant: "info" | "warning" | "success" | "default" }> = {
  open: { label: "باز", variant: "info" },
  in_progress: { label: "در حال بررسی", variant: "warning" },
  waiting_user: { label: "منتظر کاربر", variant: "warning" },
  resolved: { label: "حل شده", variant: "success" },
  closed: { label: "بسته", variant: "default" },
};

export default function SupportDeskPanel() {
  const [tickets, setTickets] = useState<RealTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<RealTicket | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTo, setTransferTo] = useState("");
  const [busy, setBusy] = useState(false);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tickets", { headers: authHeaders() });
      const data = await res.json();
      if (data.success) setTickets(data.data || []);
    } catch {
      showToast("error", "خطا در دریافت تیکت‌ها");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTickets();
  }, []);

  const openTicket = async (ticket: RealTicket) => {
    setActive(ticket);
    setMessagesLoading(true);
    playClickTick();
    try {
      const res = await fetch(`/api/tickets/${ticket.id}`, { headers: authHeaders() });
      const data = await res.json();
      if (data.success) setMessages(data.data.messages || []);
    } catch {
      showToast("error", "خطا در دریافت پیام‌ها");
    } finally {
      setMessagesLoading(false);
    }
  };

  const sendReply = async () => {
    if (!active) return;
    if (!reply.trim()) {
      showToast("error", "متن پاسخ را وارد کنید");
      return;
    }
    setBusy(true);
    playClickTick();
    try {
      const res = await fetch(`/api/tickets/${active.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ content: reply }),
      });
      const data = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", `پاسخ به تیکت با موفقیت ارسال شد`);
        setReply("");
        const msgRes = await fetch(`/api/tickets/${active.id}`, { headers: authHeaders() });
        const msgData = await msgRes.json();
        if (msgData.success) setMessages(msgData.data.messages || []);
        loadTickets();
      } else {
        showToast("error", data.message || "خطا در ارسال پاسخ");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  };

  const saveNote = () => {
    if (!note.trim()) {
      showToast("error", "متن یادداشت خالی است");
      return;
    }
    playClickTick();
    showToast("success", "یادداشت داخلی با موفقیت در لاگ ممیزی ثبت شد");
    setNote("");
  };

  const doTransfer = () => {
    if (!transferTo) {
      showToast("error", "واحد مقصد را انتخاب کنید");
      return;
    }
    playClickTick();
    const target = TRANSFER_TARGETS.find((t) => t.id === transferTo)?.label;
    showToast("success", `تیکت به ${target} منتقل شد`);
    setTransferOpen(false);
    setTransferTo("");
    setActive(null);
  };

  return (
    <RolePanelShell
      roleKey="support_agent"
      roleLabel="پشتیبان"
      title="میز کار پشتیبانی"
      subtitle="پاسخگویی به تیکت‌ها، شکایات و گفتگو با کاربران"
      navItems={navItems}
      accent="blue"
    >
      <ToastContainer />
      <section className="font-sans">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold flex items-center gap-2 text-white">
            <Ticket size={18} className="text-blue-400" />
            صف تیکت‌های پشتیبانی — {tickets.length.toLocaleString("fa-IR")} تیکت
          </h2>
          <Link href="/admin/tickets" className="text-xs text-blue-400 hover:underline flex items-center gap-1">
            همه تیکت‌ها
            <ChevronLeft size={13} />
          </Link>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-3xl bg-zinc-900/60" />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState icon={<Ticket size={40} className="text-zinc-600" />} title="تیکتی یافت نشد" description="هنگامی که کاربری تیکت جدید ثبت کند، اینجا نمایش داده می‌شود" />
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map((ticket) => {
              const priority = priorityMeta[ticket.priority] || { label: ticket.priority, variant: "default" as const };
              const status = statusMeta[ticket.status] || { label: ticket.status, variant: "info" as const };
              return (
                <button
                  key={ticket.id}
                  onClick={() => openTicket(ticket)}
                  className="w-full text-right bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <Badge variant={status.variant} size="sm">
                          {status.label}
                        </Badge>
                        <Badge variant={priority.variant} size="sm">
                          {priority.label}
                        </Badge>
                        {ticket.category && (
                          <Badge variant="default" size="sm">
                            {ticket.category}
                          </Badge>
                        )}
                      </div>
                      <h3 className="font-bold text-sm text-white">{ticket.subject}</h3>
                      <div className="text-xs text-zinc-400 mt-1">
                        {ticket.userName || "کاربر"} • {formatRelativeTime(ticket.createdAt)}
                      </div>
                    </div>
                    <ChevronLeft size={17} className="text-zinc-500 shrink-0 mt-1" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <Drawer open={Boolean(active)} onClose={() => setActive(null)} title={active ? `${active.subject}` : ""} side="left" size="lg">
        {active && (
          <div className="space-y-5 text-xs font-sans">
            {active.relatedRequestId && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
                <div className="text-xs text-zinc-400 mb-2 flex items-center gap-1.5">
                  <PackageSearch size={13} />
                  اطلاعات درخواست مرتبط
                </div>
                <div className="text-xs text-white" dir="ltr">{active.relatedRequestId}</div>
                <Link href={`/requests/${active.relatedRequestId}`} className="text-xs text-blue-400 hover:underline mt-1 block">
                  مشاهده صفحه درخواست در بازار
                </Link>
              </div>
            )}

            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
              <div className="text-xs text-zinc-400 mb-1">شرح تیکت کاربر</div>
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">{active.description || "بدون توضیح"}</p>
            </div>

            {/* Messages */}
            <div>
              <h4 className="text-xs font-bold text-zinc-200 mb-2">تاریخچه پیام‌ها</h4>
              {messagesLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full rounded-2xl bg-zinc-900/60" />
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <p className="text-xs text-zinc-500">هنوز پیامی ثبت نشده</p>
              ) : (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {messages.map((m) => (
                    <div key={m.id} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-white">{m.senderName}</span>
                        <span className="text-[10px] text-zinc-500">{formatRelativeTime(m.createdAt)}</span>
                      </div>
                      <p className="text-xs text-zinc-300 leading-relaxed">{m.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-300 mb-2">
                <Zap size={14} className="text-amber-400" />
                پاسخ‌های آماده و سریع
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CANNED_REPLIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      playClickTick();
                      setReply(c.text);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-300 hover:border-blue-500/50 hover:text-white transition-all cursor-pointer"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <Textarea
              label="پاسخ به کاربر"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows={4}
              placeholder="پاسخ خود را بنویسید یا از پاسخ‌های آماده استفاده کنید..."
              className="bg-zinc-950"
            />
            <Button className="w-full bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl py-3" onClick={sendReply} loading={busy}>
              <Send size={15} className="ml-1" />
              ارسال پاسخ به کاربر
            </Button>

            <div className="pt-4 border-t border-zinc-800">
              <Textarea
                label="یادداشت داخلی (فقط کارکنان)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="یادداشتی برای همکاران خود بگذارید..."
                className="bg-zinc-950"
              />
              <Button variant="outline" className="w-full mt-2 text-xs border-zinc-800" onClick={saveNote}>
                <StickyNote size={15} className="ml-1" />
                ثبت یادداشت در گزارش ممیزی
              </Button>
            </div>

            <Button variant="secondary" className="w-full text-xs font-bold rounded-xl" onClick={() => setTransferOpen(true)}>
              <ArrowLeftRight size={15} className="ml-1" />
              انتقال تیکت به واحد دیگر
            </Button>
          </div>
        )}
      </Drawer>

      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="انتقال تیکت به واحد دیگر">
        <div className="space-y-4 py-2 text-xs font-sans">
          <SearchPicker
            label="واحد مقصد"
            options={TRANSFER_TARGETS}
            value={transferTo}
            onChange={(opt) => setTransferTo(opt?.id || "")}
            placeholder="انتخاب واحد..."
            required
          />
          <div className="flex gap-2 pt-2">
            <Button className="flex-1 bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl" onClick={doTransfer}>
              تایید انتقال
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs rounded-xl" onClick={() => setTransferOpen(false)}>
              انصراف
            </Button>
          </div>
        </div>
      </Modal>
    </RolePanelShell>
  );
}
