"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, HelpCircle, MessageCircle, Plus, Phone, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";

interface Ticket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  category: string;
  createdAt: string;
  lastReplyAt: string;
}

type StatusVariant = "default" | "success" | "warning" | "danger" | "info";
const statusMap: Record<string, { label: string; variant: StatusVariant }> = {
  open: { label: "باز", variant: "info" },
  in_progress: { label: "در حال بررسی", variant: "warning" },
  waiting_user: { label: "منتظر پاسخ شما", variant: "warning" },
  resolved: { label: "حل شده", variant: "success" },
  closed: { label: "بسته", variant: "default" },
};

const CATEGORIES = [
  { id: "technical", label: "فنی" },
  { id: "financial", label: "مالی" },
  { id: "dispute", label: "شکایت" },
  { id: "verification", label: "احراز هویت" },
  { id: "other", label: "سایر" },
];

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ subject: "", description: "", category: "", priority: "normal" });
  const { user } = useCurrentUser();
  const isSupportAgent = user?.role === "support_agent";

  useEffect(() => {
    fetch("/api/tickets")
      .then((r) => r.json())
      .then((d) => { if (d.success) setTickets(d.data); })
      .finally(() => setLoading(false));
  }, []);

  const create = async () => {
    if (!form.subject.trim() || !form.description.trim() || !form.category) {
      showToast("error", "همه فیلدها را پر کنید");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
        setTickets([data.data, ...tickets]);
        setModalOpen(false);
        setForm({ subject: "", description: "", category: "", priority: "normal" });
      } else {
        showToast("error", data.message || "خطا");
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پشتیبانی</h1>
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus size={14} />
            تیکت جدید
          </Button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {isSupportAgent && (
          <Link
            href="/support/desk"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#3b82f6]/30 bg-[#3b82f6]/10 p-4 transition-colors hover:bg-[#3b82f6]/15"
          >
            <span className="text-sm text-[#a1a1aa]">
              شما با نقش <strong className="text-[#fafafa]">پشتیبان</strong> وارد شده‌اید. برای پاسخگویی به تیکت‌ها وارد میز کار شوید.
            </span>
            <span className="shrink-0 rounded-xl bg-[#3b82f6] px-4 py-2 text-xs font-medium text-white">
              ورود به میز کار
            </span>
          </Link>
        )}
        {/* Contact channels */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <a href="tel:02112345678" className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all">
            <Phone size={24} className="text-[#3b82f6] mb-3" />
            <h3 className="font-bold text-sm mb-1">تماس تلفنی</h3>
            <p className="text-xs text-[#71717a]" dir="ltr">021-12345678</p>
          </a>
          <a href="mailto:support@karixo.ir" className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all">
            <Mail size={24} className="text-[#22c55e] mb-3" />
            <h3 className="font-bold text-sm mb-1">ایمیل</h3>
            <p className="text-xs text-[#71717a]" dir="ltr">support@karixo.ir</p>
          </a>
          <Link href="/faq" className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all">
            <HelpCircle size={24} className="text-[#f59e0b] mb-3" />
            <h3 className="font-bold text-sm mb-1">سوالات متداول</h3>
            <p className="text-xs text-[#71717a]">پاسخ به رایج‌ترین سوالات</p>
          </Link>
        </div>

        {/* Tickets */}
        <div>
          <h2 className="font-bold text-lg mb-4 flex items-center gap-2">
            <MessageCircle size={20} />
            تیکت‌های شما
          </h2>
          {loading ? (
            <div className="text-center text-[#a1a1aa]">در حال بارگذاری...</div>
          ) : tickets.length === 0 ? (
            <EmptyState
              icon="🎫"
              title="تیکتی ندارید"
              description="در صورت نیاز به کمک، تیکت جدید ایجاد کنید"
              action={<Button onClick={() => setModalOpen(true)}>ایجاد تیکت</Button>}
            />
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => {
                const status = statusMap[t.status] || { label: t.status, variant: "default" as const };
                return (
                  <Link
                    key={t.id}
                    href={`/support/${t.id}`}
                    className="block bg-[#18181b] border border-[#27272a] rounded-2xl p-4 hover:border-[#3f3f46] transition-all"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-mono text-xs text-[#71717a]">{t.id}</span>
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                        </div>
                        <h3 className="font-bold text-sm truncate">{t.subject}</h3>
                        <p className="text-xs text-[#71717a] mt-1">
                          {formatJalaliDate(t.createdAt)}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="ایجاد تیکت جدید">
        <div className="space-y-4">
          <Input
            label="موضوع"
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            placeholder="موضوع تیکت..."
            required
          />
          <SearchPicker
            options={CATEGORIES}
            value={form.category}
            onChange={(opt) => setForm({ ...form, category: opt?.id || "" })}
            label="دسته‌بندی"
            placeholder="انتخاب دسته"
            required
          />
          <Textarea
            label="توضیحات"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={5}
            placeholder="مشکل خود را با جزئیات شرح دهید..."
            required
          />
          <div className="flex gap-2">
            <Button className="flex-1" onClick={create} loading={creating}>ارسال</Button>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
