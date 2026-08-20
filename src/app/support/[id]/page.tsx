"use client";

import { useState, useEffect, useRef, use } from "react";
import Link from "next/link";
import { ArrowRight, Send, Headphones, User as UserIcon, MessageSquare, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDateTime, formatRelativeTime } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

interface TicketMessage {
  id: string;
  senderName: string;
  senderRole: "user" | "support";
  content: string;
  createdAt: string;
}

interface TicketDetail {
  id: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  createdAt: string;
  messages: TicketMessage[];
}

type Variant = "default" | "success" | "warning" | "danger" | "info";

const statusMap: Record<string, { label: string; variant: Variant }> = {
  open: { label: "باز", variant: "info" },
  in_progress: { label: "در حال بررسی", variant: "warning" },
  waiting_user: { label: "منتظر پاسخ شما", variant: "warning" },
  resolved: { label: "حل شده", variant: "success" },
  closed: { label: "بسته", variant: "default" },
};

const categoryLabels: Record<string, string> = {
  technical: "پشتیبانی فنی",
  financial: "امور مالی، پرداخت و تسویه",
  dispute: "داوری و حل اختلاف",
  verification: "احراز هویت و مدارک",
  support: "پشتیبانی عمومی",
  other: "سایر موارد",
};

export default function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(`/api/tickets/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setTicket(d.data);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [ticket?.messages.length]);

  const send = async () => {
    if (!reply.trim() || !ticket) return;
    setSending(true);
    playClickTick();

    const optimistic: TicketMessage = {
      id: `tmp_${Date.now()}`,
      senderName: "شما",
      senderRole: "user",
      content: reply.trim(),
      createdAt: new Date().toISOString(),
    };
    setTicket({ ...ticket, messages: [...ticket.messages, optimistic] });
    setReply("");

    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: optimistic.content }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.message || "خطا در ارسال پیام");
      } else {
        playSuccessChime();
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050507] p-6 max-w-3xl mx-auto flex items-center justify-center text-xs text-zinc-400">
        در حال بارگذاری گفتگو و جزئیات تیکت...
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center flex-col gap-4">
        <span className="text-5xl">🎫</span>
        <p className="text-zinc-400">تیکت مورد نظر یافت نشد</p>
        <Link href="/support">
          <Button variant="outline" className="border-zinc-800 text-xs">بازگشت به پشتیبانی</Button>
        </Link>
      </div>
    );
  }

  const status = statusMap[ticket.status] || { label: ticket.status, variant: "default" as const };
  const isClosed = ticket.status === "closed";

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/support" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به مرکز پشتیبانی</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <MessageSquare size={16} className="text-blue-400" />
            <span>پیگیری پرونده تیکت</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {/* Ticket header */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8">
          <div className="flex items-center gap-2 flex-wrap mb-3 text-xs">
            <Badge variant={status.variant}>{status.label}</Badge>
            <Badge variant="default">{categoryLabels[ticket.category] || ticket.category}</Badge>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{ticket.subject}</h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{ticket.description}</p>
          <p className="text-[11px] text-zinc-500 mt-4">
            ثبت شده در تاریخ {formatJalaliDateTime(ticket.createdAt)}
          </p>
        </div>

        {/* Conversation */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="font-bold text-sm text-zinc-200 mb-2">تاریخچه پاسخ‌ها و مکاتبه</h3>

          {ticket.messages.map((msg) => {
            const isSupport = msg.senderRole === "support";
            return (
              <div key={msg.id} className={`flex gap-3 ${isSupport ? "" : "flex-row-reverse"}`}>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    isSupport ? "bg-blue-500/15 border-blue-500/30 text-blue-400" : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  }`}
                >
                  {isSupport ? <Headphones size={16} /> : <UserIcon size={16} />}
                </div>

                <div className={`max-w-[80%] ${isSupport ? "" : "text-left"}`}>
                  <div
                    className={`rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed ${
                      isSupport
                        ? "bg-zinc-950 border border-zinc-800 text-zinc-200 rounded-tr-md text-right"
                        : "bg-blue-600 text-white rounded-tl-md text-right"
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.content}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-1 px-1 justify-start">
                    <span className="text-[10px] text-zinc-400 font-bold">{msg.senderName}</span>
                    <span className="text-[10px] text-zinc-500">{formatRelativeTime(msg.createdAt)}</span>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        {/* Reply */}
        {isClosed ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 text-center text-xs text-zinc-400">
            این تیکت مختومه اعلام شده است. برای موضوع جدید، تیکت تازه ایجاد فرمایید.
          </div>
        ) : (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5">
            <div className="flex items-end gap-2">
              <textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={2}
                placeholder="پاسخ خود را بنویسید..."
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-3 text-xs sm:text-sm text-white outline-none
                  focus:border-blue-500 resize-none transition-all"
              aria-label="پاسخ خود را بنویسید" />
              <Button onClick={send} loading={sending} disabled={!reply.trim()} size="lg" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-2xl">
                <Send size={15} />
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
