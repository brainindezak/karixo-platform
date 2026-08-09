"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Star, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (rating === 0) {
      showToast("error", "لطفا امتیاز خود را انتخاب کنید");
      return;
    }
    if (!comment.trim()) {
      showToast("error", "لطفا نظر خود را بنویسید");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: id, rating, comment, specialistId: "spc_001" }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message);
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

  const ratingLabels = ["", "خیلی بد", "بد", "متوسط", "خوب", "عالی"];

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${id}`} className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">ثبت نظر</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-8">
          <h2 className="text-xl font-bold mb-2 text-center">تجربه خود را با ما به اشتراک بگذارید</h2>
          <p className="text-sm text-[#a1a1aa] text-center mb-8">
            نظر شما به سایر کاربران و متخصص کمک می‌کند
          </p>

          {/* Star rating */}
          <div className="flex flex-col items-center gap-3 mb-8">
            <div className="flex items-center gap-2" dir="ltr">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="transition-transform hover:scale-110"
                >
                  <Star
                    size={40}
                    className={`transition-colors ${
                      (hoverRating || rating) >= star
                        ? "fill-[#f59e0b] text-[#f59e0b]"
                        : "text-[#3f3f46]"
                    }`}
                  />
                </button>
              ))}
            </div>
            {(hoverRating || rating) > 0 && (
              <p className="text-sm font-medium text-[#f59e0b]">
                {ratingLabels[hoverRating || rating]}
              </p>
            )}
          </div>

          <div className="mb-6">
            <Textarea
              label="نظر شما"
              placeholder="از کیفیت کار، برخورد متخصص، زمان‌بندی و... بنویسید..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={5}
              required
              hint="حداقل ۲۰ کاراکتر"
            />
          </div>

          <div className="flex gap-2">
            <Button className="flex-1" size="lg" onClick={handleSubmit} loading={submitting}>
              <Send size={16} />
              ارسال نظر
            </Button>
            <Link href={`/client/requests/${id}`}>
              <Button variant="secondary" size="lg">انصراف</Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
