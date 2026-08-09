"use client";

import { useState, use } from "react";
import Link from "next/link";
import { ArrowRight, AlertTriangle, FileText, DollarSign, CheckCircle, XCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Textarea } from "@/components/ui/Textarea";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast } from "@/components/ui/Toast";

const mockDispute = {
  id: "DSP-001",
  requestId: "REQ-102",
  requestTitle: "تعمیر کولر گازی در تهران",
  client: "علی محمدی",
  specialist: "حسین رضایی",
  amount: 450000,
  escrowStatus: "disputed",
  reason: "خدمات ناقص انجام شده",
  description: "متخصص کولر را سرویس کرد اما مشکل سرمایش همچنان وجود دارد و پس از تماس پاسخگو نیست.",
  status: "under_review",
  evidence: ["تصویر فاکتور", "ویدیو عملکرد کولر"],
  createdAt: "1404/02/10 14:20",
  timeline: [
    { at: "1404/02/10 14:20", title: "اختلاف ثبت شد", actor: "علی محمدی" },
    { at: "1404/02/10 14:40", title: "پرداخت در صندوق امانت مسدود شد", actor: "سیستم" },
    { at: "1404/02/10 15:10", title: "کارشناس پشتیبانی پرونده را بررسی کرد", actor: "پشتیبان" },
  ],
};

export default function AdminDisputeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [decision, setDecision] = useState("");
  const [confirm, setConfirm] = useState<"release" | "refund" | "close" | null>(null);
  const [loading, setLoading] = useState(false);

  const handleDecision = () => {
    if (!decision.trim() && confirm !== "close") {
      showToast("error", "متن تصمیم داوری را وارد کنید");
      return;
    }
    setLoading(true);
    setTimeout(() => {
      const messages = {
        release: "تصمیم ثبت شد: وجه به متخصص آزاد می‌شود",
        refund: "تصمیم ثبت شد: وجه به مشتری بازگشت داده می‌شود",
        close: "پرونده اختلاف بسته شد",
      };
      showToast("success", messages[confirm || "close"]);
      setConfirm(null);
      setLoading(false);
    }, 800);
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/admin/disputes" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پرونده اختلاف {id}</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 space-y-6">
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#ef4444]/10 flex items-center justify-center text-[#ef4444] shrink-0">
                <AlertTriangle size={24} />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <Badge variant="danger">اختلاف فعال</Badge>
                  <Badge variant="warning">در حال بررسی</Badge>
                </div>
                <h2 className="font-bold text-xl mb-2">{mockDispute.reason}</h2>
                <p className="text-sm text-[#a1a1aa] leading-relaxed">{mockDispute.description}</p>
              </div>
            </div>
          </div>

          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <h3 className="font-bold mb-4 flex items-center gap-2">
              <FileText size={18} />
              مدارک و شواهد
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {mockDispute.evidence.map((item) => (
                <div key={item} className="bg-[#09090b] border border-[#27272a] rounded-2xl p-4 flex items-center gap-3">
                  <FileText size={18} className="text-[#3b82f6]" />
                  <span className="text-sm">{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <h3 className="font-bold mb-4">خط زمانی پرونده</h3>
            <div className="space-y-4">
              {mockDispute.timeline.map((item, index) => (
                <div key={index} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className="w-8 h-8 rounded-full bg-[#3b82f6]/10 border border-[#3b82f6]/30 flex items-center justify-center text-[#3b82f6] text-xs font-bold">
                      {(index + 1).toLocaleString("fa-IR")}
                    </div>
                    {index < mockDispute.timeline.length - 1 && <div className="w-px h-8 bg-[#27272a] mt-2" />}
                  </div>
                  <div>
                    <div className="font-medium text-sm">{item.title}</div>
                    <div className="text-xs text-[#71717a] mt-1">{item.actor} • {item.at}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <aside className="space-y-6">
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 sticky top-24">
            <h3 className="font-bold mb-4">تصمیم داوری</h3>
            <div className="space-y-3 mb-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">درخواست</span>
                <span className="font-medium text-left">{mockDispute.requestTitle}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">مشتری</span>
                <span>{mockDispute.client}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a1a1aa]">متخصص</span>
                <span>{mockDispute.specialist}</span>
              </div>
              <div className="flex justify-between pt-3 border-t border-[#27272a]">
                <span className="text-[#a1a1aa]">مبلغ Escrow</span>
                <span className="font-bold text-[#3b82f6]">{mockDispute.amount.toLocaleString("fa-IR")} تومان</span>
              </div>
            </div>

            <Textarea value={decision} onChange={(e) => setDecision(e.target.value)} rows={4} placeholder="متن تصمیم و توضیح داوری..." />

            <div className="space-y-2 mt-4">
              <Button className="w-full" variant="success" onClick={() => setConfirm("release")}>
                <CheckCircle size={16} />
                آزادسازی وجه به متخصص
              </Button>
              <Button className="w-full" variant="danger" onClick={() => setConfirm("refund")}>
                <XCircle size={16} />
                بازگشت وجه به مشتری
              </Button>
              <Button className="w-full" variant="secondary" onClick={() => setConfirm("close")}>
                <ShieldCheck size={16} />
                بستن بدون اقدام مالی
              </Button>
            </div>
          </div>
        </aside>
      </main>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={handleDecision}
        title="ثبت تصمیم نهایی؟"
        description="این اقدام در گزارش حسابرسی ثبت می‌شود و ممکن است وضعیت مالی تراکنش را تغییر دهد."
        confirmText="ثبت تصمیم"
        variant={confirm === "refund" ? "danger" : "warning"}
        loading={loading}
      />
    </div>
  );
}
