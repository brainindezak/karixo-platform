"use client";

import { useState, useEffect, useRef, use } from "react";
import Link from "next/link";
import { ArrowRight, Send, Headphones, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { showToast } from "@/components/ui/Toast";
import { formatJalaliDateTime, formatRelativeTime } from "@/core/utils/jalali";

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
  technical: "فنی",
  financial: "مالی",
  dispute: "شکایت",
  verification: "احراز هویت",
  support: "پشتیبانی",
  other: "سایر",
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
      if (!res.ok) showToast("error", data.message || "خطا در ارسال پیام");
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090b] p-6 max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-28 w-full rounded-3xl" />
        <Skeleton className="h-72 w-full rounded-3xl" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center flex-col gap-4">
        <span className="text-6xl">🎫</span>
        <p className="text-[#a1a1aa]">تیکت یافت نشد</p>
        <Link href="/support">
          <Button>بازگشت به پشتیبانی</Button>
        </Link>
      </div>
    );
  }

  const status = statusMap[ticket.status] || { label: ticket.status, variant: "default" as const };
  const isClosed = ticket.status === "closed";

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/support" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm font-mono">{ticket.id}</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Ticket header */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <div className="flex items-center gap-2 flex-wrap mb-3">
            <Badge variant={status.variant}>{status.label}</Badge>
            <Badge variant="default">{categoryLabels[ticket.category] || ticket.category}</Badge>
          </div>
          <h2 className="text-xl font-bold mb-2">{ticket.subject}</h2>
          <p className="text-sm text-[#a1a1aa] leading-relaxed">{ticket.description}</p>
          <p className="text-xs text-[#52525b] mt-4">
            ایجاد شده در {formatJalaliDateTime(ticket.createdAt)}
          </p>
        </div>

        {/* Conversation */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 space-y-4">
          <h3 className="font-bold text-sm text-[#a1a1aa] mb-2">گفتگو</h3>

          {ticket.messages.map((msg) => {
            const isSupport = msg.senderRole === "support";
            return (
              <div key={msg.id} className={`flex gap-3 ${isSupport ? "" : "flex-row-reverse"}`}>
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    isSupport ? "bg-[#3b82f6]/15 text-[#3b82f6]" : "bg-[#22c55e]/15 text-[#22c55e]"
                  }`}
                >
                  {isSupport ? <Headphones size={16} /> : <UserIcon size={16} />}
                </div>

                <div className={`max-w-[78%] ${isSupport ? "" : "text-left"}`}>
                  <div
                    className={`rounded-2xl px-4 py-3 ${
                      isSupport
                        ? "bg-[#09090b] border border-[#27272a] rounded-tr-md"
                        : "bg-[#3b82f6] text-white rounded-tl-md"
                    }`}
                  >
                    <p className="text-sm leading-relaxed text-right">{msg.content}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-1 px-1">
                    <span className="text-[10px] text-[#71717a]">{msg.senderName}</span>
                    <span className="text-[10px] text-[#52525b]">{formatRelativeTime(msg.createdAt)}</span>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        {/* Reply */}
        {isClosed ? (
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 text-center text-sm text-[#71717a]">
            این تیکت بسته شده است. برای موضوع جدید، تیکت تازه ایجاد کنید.
          </div>
        ) : (
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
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
                className="flex-1 bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-sm outline-none
                  focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20 resize-none transition-all"
              />
              <Button onClick={send} loading={sending} disabled={!reply.trim()} size="lg">
                <Send size={16} />
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
