"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, MessageCircle, UserCheck, Clock, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { Drawer } from "@/components/ui/Drawer";
import { Textarea } from "@/components/ui/Textarea";
import { showToast } from "@/components/ui/Toast";

const MOCK_TICKETS = [
  {
    id: "TIC-001",
    user: "علی محمدی",
    phone: "09123456789",
    subject: "مشکل در پرداخت",
    description: "پرداخت انجام شد اما وضعیت درخواست تغییر نکرده است.",
    status: "open",
    priority: "high",
    category: "financial",
    assignedTo: "مدیر مالی",
    createdAt: "1404/02/10 14:32",
  },
  {
    id: "TIC-002",
    user: "حسین رضایی",
    phone: "09123456780",
    subject: "درخواست بررسی احراز هویت",
    description: "مدارک من چند روز است در انتظار بررسی مانده است.",
    status: "in_progress",
    priority: "normal",
    category: "verification",
    assignedTo: "پشتیبان علی",
    createdAt: "1404/02/09 10:15",
  },
  {
    id: "TIC-003",
    user: "مریم حسینی",
    phone: "09356789012",
    subject: "نحوه ثبت شکایت",
    description: "برای خدمات ناقص چگونه شکایت ثبت کنم؟",
    status: "resolved",
    priority: "normal",
    category: "support",
    assignedTo: "پشتیبان سارا",
    createdAt: "1404/02/08 09:00",
  },
];

type Ticket = (typeof MOCK_TICKETS)[number];

type StatusVariant = "default" | "success" | "warning" | "danger" | "info";
const statusMap: Record<string, { label: string; variant: StatusVariant }> = {
  open: { label: "باز", variant: "info" },
  in_progress: { label: "در حال بررسی", variant: "warning" },
  waiting_user: { label: "منتظر کاربر", variant: "warning" },
  resolved: { label: "حل شده", variant: "success" },
  closed: { label: "بسته", variant: "default" },
};

const priorityMap: Record<string, { label: string; variant: StatusVariant }> = {
  low: { label: "کم", variant: "default" },
  normal: { label: "عادی", variant: "info" },
  high: { label: "زیاد", variant: "warning" },
  urgent: { label: "فوری", variant: "danger" },
};

export default function AdminTicketsPage() {
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [reply, setReply] = useState("");

  const filtered = MOCK_TICKETS.filter((t) => {
    if (activeTab !== "all" && t.status !== activeTab) return false;
    if (search && !t.subject.includes(search) && !t.user.includes(search) && !t.phone.includes(search)) return false;
    return true;
  });

  const sendReply = () => {
    if (!reply.trim()) {
      showToast("error", "متن پاسخ را وارد کنید");
      return;
    }
    showToast("success", "پاسخ ارسال شد و تیکت به‌روزرسانی گردید");
    setReply("");
    setSelected(null);
  };

  const closeTicket = () => {
    showToast("success", "تیکت بسته شد");
    setSelected(null);
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">مدیریت تیکت‌ها</h1>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: "باز", value: MOCK_TICKETS.filter((t) => t.status === "open").length, icon: <MessageCircle size={18} />, color: "text-[#3b82f6]" },
            { label: "در حال بررسی", value: MOCK_TICKETS.filter((t) => t.status === "in_progress").length, icon: <Clock size={18} />, color: "text-[#f59e0b]" },
            { label: "حل شده", value: MOCK_TICKETS.filter((t) => t.status === "resolved").length, icon: <CheckCircle size={18} />, color: "text-[#22c55e]" },
            { label: "اختصاص یافته", value: MOCK_TICKETS.filter((t) => t.assignedTo).length, icon: <UserCheck size={18} />, color: "text-[#a1a1aa]" },
          ].map((s) => (
            <div key={s.label} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
              <div className={`${s.color} mb-2`}>{s.icon}</div>
              <div className="text-2xl font-bold">{s.value.toLocaleString("fa-IR")}</div>
              <div className="text-xs text-[#71717a] mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="mb-6 max-w-md">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجوی تیکت..." icon={<Search size={16} />} />
        </div>

        <Tabs
          tabs={[
            { id: "all", label: "همه", count: MOCK_TICKETS.length },
            { id: "open", label: "باز", count: MOCK_TICKETS.filter((t) => t.status === "open").length },
            { id: "in_progress", label: "در حال بررسی", count: MOCK_TICKETS.filter((t) => t.status === "in_progress").length },
            { id: "resolved", label: "حل شده", count: MOCK_TICKETS.filter((t) => t.status === "resolved").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          <div className="space-y-3">
            {filtered.map((ticket) => {
              const status = statusMap[ticket.status];
              const priority = priorityMap[ticket.priority];
              return (
                <button
                  key={ticket.id}
                  onClick={() => setSelected(ticket)}
                  className="w-full bg-[#18181b] border border-[#27272a] rounded-3xl p-5 text-right hover:border-[#3f3f46] transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <span className="font-mono text-xs text-[#71717a]">{ticket.id}</span>
                        <Badge variant={status.variant}>{status.label}</Badge>
                        <Badge variant={priority.variant}>اولویت {priority.label}</Badge>
                      </div>
                      <h3 className="font-bold text-sm mb-1">{ticket.subject}</h3>
                      <p className="text-xs text-[#a1a1aa] line-clamp-1">{ticket.description}</p>
                    </div>
                    <div className="text-xs text-[#71717a] shrink-0">
                      <div>{ticket.user}</div>
                      <div className="mt-1 font-mono">{ticket.createdAt}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Tabs>
      </main>

      <Drawer open={!!selected} onClose={() => setSelected(null)} title={selected ? `تیکت ${selected.id}` : ""} side="left" size="lg">
        {selected && (
          <div className="space-y-5">
            <div>
              <h2 className="font-bold text-lg mb-2">{selected.subject}</h2>
              <div className="flex gap-2 flex-wrap">
                <Badge variant={statusMap[selected.status].variant}>{statusMap[selected.status].label}</Badge>
                <Badge variant={priorityMap[selected.priority].variant}>اولویت {priorityMap[selected.priority].label}</Badge>
              </div>
            </div>

            <div className="bg-[#09090b] border border-[#27272a] rounded-2xl p-4">
              <div className="text-xs text-[#71717a] mb-2">کاربر</div>
              <div className="font-medium">{selected.user}</div>
              <div className="text-xs text-[#71717a] mt-1 font-mono">{selected.phone}</div>
            </div>

            <div className="bg-[#09090b] border border-[#27272a] rounded-2xl p-4">
              <div className="text-xs text-[#71717a] mb-2">شرح تیکت</div>
              <p className="text-sm leading-relaxed">{selected.description}</p>
            </div>

            <Textarea label="پاسخ پشتیبانی" value={reply} onChange={(e) => setReply(e.target.value)} rows={5} placeholder="پاسخ خود را بنویسید..." />

            <div className="flex gap-2">
              <Button className="flex-1" onClick={sendReply}>ارسال پاسخ</Button>
              <Button variant="success" onClick={closeTicket}>بستن تیکت</Button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
