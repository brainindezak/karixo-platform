"use client";

import { useState } from "react";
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
import { showToast } from "@/components/ui/Toast";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

const navItems: PanelNavItem[] = [
  { href: "/support/desk", label: "میز کار پشتیبانی", icon: <LayoutDashboard size={18} /> },
  { href: "/admin/tickets", label: "همه تیکت‌ها", icon: <Ticket size={18} /> },
  { href: "/chat", label: "گفتگوها", icon: <MessageSquare size={18} /> },
];

interface DeskTicket {
  id: string;
  subject: string;
  user: string;
  priority: "high" | "normal" | "low";
  status: "open" | "waiting_user" | "in_progress";
  order?: { id: string; title: string; amount: number };
  at: string;
}

const tickets: DeskTicket[] = [
  { id: "TIC-004", subject: "مشکل در ثبت درخواست", user: "علی محمدی", priority: "high", status: "open", order: { id: "REQ-2841", title: "تعمیر کولر گازی", amount: 450000 }, at: new Date(Date.now() - 900000).toISOString() },
  { id: "TIC-005", subject: "تاخیر متخصص در مراجعه", user: "مریم حسینی", priority: "high", status: "in_progress", order: { id: "REQ-2902", title: "نظافت منزل", amount: 850000 }, at: new Date(Date.now() - 5400000).toISOString() },
  { id: "TIC-006", subject: "سوال درباره فاکتور", user: "احمد کریمی", priority: "normal", status: "waiting_user", at: new Date(Date.now() - 43200000).toISOString() },
];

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
};

const statusMeta: Record<string, { label: string; variant: "info" | "warning" | "success" }> = {
  open: { label: "باز", variant: "info" },
  in_progress: { label: "در حال بررسی", variant: "warning" },
  waiting_user: { label: "منتظر کاربر", variant: "warning" },
};

export default function SupportDeskPanel() {
  const [active, setActive] = useState<DeskTicket | null>(null);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTo, setTransferTo] = useState("");
  const [busy, setBusy] = useState(false);

  const sendReply = () => {
    if (!reply.trim()) {
      showToast("error", "متن پاسخ را وارد کنید");
      return;
    }
    setBusy(true);
    setTimeout(() => {
      showToast("success", `پاسخ به ${active?.id} ارسال شد`);
      setReply("");
      setBusy(false);
    }, 600);
  };

  const saveNote = () => {
    if (!note.trim()) {
      showToast("error", "متن یادداشت خالی است");
      return;
    }
    showToast("success", "یادداشت داخلی ثبت شد (برای کاربر نمایش داده نمی‌شود)");
    setNote("");
  };

  const doTransfer = () => {
    if (!transferTo) {
      showToast("error", "واحد مقصد را انتخاب کنید");
      return;
    }
    const target = TRANSFER_TARGETS.find((t) => t.id === transferTo)?.label;
    showToast("success", `تیکت ${active?.id} به ${target} منتقل شد`);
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
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Ticket size={18} className="text-[#3b82f6]" />
            صف تیکت‌های من
          </h2>
          <Link href="/admin/tickets" className="text-xs text-[#3b82f6] hover:underline flex items-center gap-1">
            همه تیکت‌ها
            <ChevronLeft size={13} />
          </Link>
        </div>

        <div className="space-y-3">
          {tickets.map((ticket) => {
            const priority = priorityMeta[ticket.priority];
            const status = statusMeta[ticket.status];
            return (
              <button
                key={ticket.id}
                onClick={() => setActive(ticket)}
                className="w-full text-right bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs text-[#71717a]">{ticket.id}</span>
                      <Badge variant={status.variant} size="sm">{status.label}</Badge>
                      <Badge variant={priority.variant} size="sm">{priority.label}</Badge>
                    </div>
                    <h3 className="font-bold text-sm">{ticket.subject}</h3>
                    <div className="text-xs text-[#71717a] mt-1">
                      {ticket.user} • {formatRelativeTime(ticket.at)}
                    </div>
                    {ticket.order && (
                      <div className="mt-2 inline-flex items-center gap-2 text-[10px] text-[#a1a1aa] bg-[#09090b] border border-[#27272a] rounded-lg px-2 py-1">
                        <PackageSearch size={11} />
                        {ticket.order.id} — {ticket.order.title} — {formatToman(ticket.order.amount)}
                      </div>
                    )}
                  </div>
                  <ChevronLeft size={17} className="text-[#52525b] shrink-0 mt-1" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Workspace drawer */}
      <Drawer open={!!active} onClose={() => setActive(null)} title={active ? `${active.id} — ${active.subject}` : ""} side="left" size="lg">
        {active && (
          <div className="space-y-5">
            {/* Order context */}
            {active.order && (
              <div className="bg-[#09090b] border border-[#27272a] rounded-2xl p-4">
                <div className="text-xs text-[#71717a] mb-2 flex items-center gap-1.5">
                  <PackageSearch size={13} />
                  اطلاعات سفارش مرتبط
                </div>
                <div className="text-sm font-medium">{active.order.title}</div>
                <div className="text-xs text-[#a1a1aa] mt-1 font-mono">
                  {active.order.id} • {formatToman(active.order.amount)}
                </div>
              </div>
            )}

            {/* Canned replies */}
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-[#a1a1aa] mb-2">
                <Zap size={14} className="text-[#f59e0b]" />
                پاسخ‌های آماده
              </div>
              <div className="flex flex-wrap gap-2">
                {CANNED_REPLIES.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setReply(c.text)}
                    className="px-3 py-1.5 rounded-full border border-[#27272a] text-xs text-[#a1a1aa] hover:border-[#3b82f6]/50 hover:text-[#3b82f6] transition-all"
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
              rows={5}
              placeholder="پاسخ خود را بنویسید یا از پاسخ‌های آماده استفاده کنید..."
            />
            <Button className="w-full" onClick={sendReply} loading={busy}>
              <Send size={15} />
              ارسال پاسخ
            </Button>

            {/* Internal note */}
            <div className="pt-4 border-t border-[#27272a]">
              <Textarea
                label="یادداشت داخلی (فقط کارکنان)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="یادداشتی برای همکاران خود بگذارید..."
              />
              <Button variant="outline" className="w-full mt-2" onClick={saveNote}>
                <StickyNote size={15} />
                ثبت یادداشت
              </Button>
            </div>

            <Button variant="secondary" className="w-full" onClick={() => setTransferOpen(true)}>
              <ArrowLeftRight size={15} />
              انتقال تیکت به واحد دیگر
            </Button>
          </div>
        )}
      </Drawer>

      {/* Transfer modal */}
      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="انتقال تیکت">
        <div className="space-y-4">
          <SearchPicker
            label="واحد مقصد"
            options={TRANSFER_TARGETS}
            value={transferTo}
            onChange={(opt) => setTransferTo(opt?.id || "")}
            placeholder="انتخاب واحد"
            required
          />
          <div className="flex gap-2">
            <Button className="flex-1" onClick={doTransfer}>تایید انتقال</Button>
            <Button variant="secondary" onClick={() => setTransferOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>
    </RolePanelShell>
  );
}
