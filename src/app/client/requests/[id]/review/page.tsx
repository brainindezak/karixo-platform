"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Star, Send, Sparkles, CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [specialistId, setSpecialistId] = useState<string | null>(null);
  const [specialistName, setSpecialistName] = useState<string>("");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetch(`/api/requests/${id}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setSpecialistId(data.data.selectedSpecialistId || null);
          setSpecialistName(data.data.selectedOffer?.specialistName || "متخصص کاریکسو");
        } else {
          setLoadError(true);
        }
      })
      .catch(() => setLoadError(true));
  }, [id]);

  const handleSubmit = async () => {
    if (rating === 0) {
      showToast("error", "لطفا امتیاز کلی خود را انتخاب کنید");
      return;
    }
    if (!comment.trim()) {
      showToast("error", "لطفا نظر خود را بنویسید");
      return;
    }
    if (!specialistId) {
      showToast("error", "متخصص انتخاب شده‌ای برای این درخواست یافت نشد");
      return;
    }
    setSubmitting(true);
    playClickTick();
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId: id, rating, comment, specialistId }),
      });
      const data = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", data.message || "نظر و امتیاز شما با موفقیت ثبت شد");
        setTimeout(() => router.push(`/client/requests/${id}`), 800);
      } else {
        showToast("error", data.message || "خطا در ثبت نظر");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const ratingLabels = ["", "خیلی ضعیف", "ضعیف", "متوسط", "خوب و رضایت‌بخش", "فوق‌العاده و عالی"];

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${id}`} className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به درخواست</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Star size={16} className="text-amber-400 fill-amber-400" />
            <span>ثبت نظر و امتیاز پایان کار</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
        {loadError && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-6 text-xs text-red-400 text-center">
            امکان دریافت اطلاعات درخواست وجود نداشت — مطمئن شوید متخصص برای این پروژه انتخاب شده است
          </div>
        )}

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mx-auto mb-3">
              <Star size={24} className="fill-amber-400" />
            </div>
            <h2 className="text-xl font-bold text-white mb-1">
              ثبت بازخورد برای {specialistName}
            </h2>
            <p className="text-xs text-zinc-400">
              امتیاز و بازخورد شفاف شما، شاخص اعتماد متخصصین را تعیین کرده و به تصمیم‌گیری سایر کارفرمایان کمک می‌کند.
            </p>
          </div>

          {/* Star rating */}
          <div className="flex flex-col items-center gap-3 mb-8 p-6 bg-zinc-950/60 border border-zinc-800/80 rounded-2xl">
            <div className="text-xs text-zinc-400 mb-1">میزان رضایت کلی از خدمات انجام شده</div>
            <div className="flex items-center gap-2" dir="ltr">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => {
                    playClickTick();
                    setRating(star);
                  }}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="transition-transform hover:scale-115 cursor-pointer p-1"
                >
                  <Star
                    size={38}
                    className={`transition-colors ${
                      (hoverRating || rating) >= star
                        ? "fill-amber-400 text-amber-400"
                        : "text-zinc-700"
                    }`}
                  />
                </button>
              ))}
            </div>
            {(hoverRating || rating) > 0 && (
              <p className="text-sm font-bold text-amber-400 mt-1">
                {ratingLabels[hoverRating || rating]}
              </p>
            )}
          </div>

          <div className="mb-6 space-y-2">
            <label className="block text-xs font-medium text-zinc-300" htmlFor="client-requests-id-review-page-f1">
              متن نظر و جزئیات تجربه همکاری <span className="text-red-400">*</span>
            </label>
            <textarea id="client-requests-id-review-page-f1"
              placeholder="در مورد کیفیت کار، دقت در زمان‌بندی، اخلاق حرفه‌ای، تمیزی محیط و منصفانه بودن قیمت بنویسید..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={5}
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-all resize-none"
            aria-label="در مورد کیفیت کار، دقت در زمان‌بندی، اخلاق حرفه‌ای، تمیزی محیط و منصفانه بودن قیمت بنویسید" />
          </div>

          <div className="flex gap-2">
            <Button className="flex-1 cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-2xl py-3.5 text-xs shadow-lg shadow-blue-600/25" size="lg" onClick={handleSubmit} loading={submitting}>
              <Send size={15} className="ml-1.5" />
              ثبت نهایی نظر و امتیاز
            </Button>
            <Link href={`/client/requests/${id}`}>
              <Button variant="outline" size="lg" className="rounded-2xl border-zinc-800 text-zinc-300 text-xs">انصراف</Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
