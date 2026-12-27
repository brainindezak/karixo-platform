"use client";

import { useState } from "react";
import { Send, Star } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

export interface SubmittedReview {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

const RATING_LABELS = ["", "خیلی ضعیف", "ضعیف", "متوسط", "خوب و رضایت‌بخش", "فوق‌العاده و عالی"];

/**
 * Customer review/rating form for a completed project. Used both by the
 * dedicated review page (notification link target) and inline on the
 * customer's project page, so the review never depends on the notification
 * alone. The specialist is always derived server-side from the request —
 * only requestId + rating + comment are sent.
 */
export function ReviewForm({
  requestId,
  specialistName,
  onSubmitted,
}: {
  requestId: string;
  specialistName?: string | null;
  onSubmitted?: (review: SubmittedReview) => void;
}) {
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<SubmittedReview | null>(null);

  const handleSubmit = async () => {
    if (rating === 0) {
      showToast("error", "لطفا امتیاز کلی خود را انتخاب کنید");
      return;
    }
    if (!comment.trim()) {
      showToast("error", "لطفا نظر خود را بنویسید");
      return;
    }
    setSubmitting(true);
    playClickTick();
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId, rating, comment }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        playSuccessChime();
        showToast("success", data.message || "نظر و امتیاز شما با موفقیت ثبت شد");
        const review: SubmittedReview = {
          id: data.data?.id,
          rating: data.data?.rating ?? rating,
          comment: data.data?.comment ?? comment,
          createdAt: data.data?.createdAt ?? new Date().toISOString(),
        };
        setSubmitted(review);
        onSubmitted?.(review);
      } else {
        showToast("error", data?.message || "خطا در ثبت نظر");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return <ReviewSubmittedNotice review={submitted} />;
  }

  return (
    <div>
      <div className="mb-6 text-center">
        <h2 className="mb-1 text-xl font-bold text-text">
          ثبت بازخورد{specialistName ? <> برای {specialistName}</> : null}
        </h2>
        <p className="text-xs text-text-muted">
          امتیاز و بازخورد شفاف شما، شاخص اعتماد متخصصین را تعیین کرده و به تصمیم‌گیری سایر کارفرمایان کمک می‌کند.
        </p>
      </div>

      <div className="mb-8 flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-muted p-6">
        <div className="mb-1 text-xs text-text-muted">میزان رضایت کلی از خدمات انجام شده</div>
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
                    : "text-border-light"
                }`}
              />
            </button>
          ))}
        </div>
        {(hoverRating || rating) > 0 && (
          <p className="mt-1 text-sm font-bold text-warning">
            {RATING_LABELS[hoverRating || rating]}
          </p>
        )}
      </div>

      <div className="mb-6 space-y-2">
        <label className="block text-xs font-medium text-text-secondary" htmlFor={`review-comment-${requestId}`}>
          متن نظر و جزئیات تجربه همکاری <span className="text-danger">*</span>
        </label>
        <textarea
          id={`review-comment-${requestId}`}
          placeholder="در مورد کیفیت کار، دقت در زمان‌بندی، اخلاق حرفه‌ای، تمیزی محیط و منصفانه بودن قیمت بنویسید..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={5}
          required
          className="w-full resize-none rounded-2xl border border-border bg-surface-muted px-4 py-3 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent"
          aria-label="در مورد کیفیت کار، دقت در زمان‌بندی، اخلاق حرفه‌ای، تمیزی محیط و منصفانه بودن قیمت بنویسید"
        />
      </div>

      <Button className="cta-shine w-full" size="lg" onClick={handleSubmit} loading={submitting}>
        <Send size={15} />
        ثبت نهایی نظر و امتیاز
      </Button>
    </div>
  );
}

/** Read-only state shown after the customer has already reviewed. */
export function ReviewSubmittedNotice({ review }: { review: SubmittedReview }) {
  return (
    <div className="text-center">
      <div className="mb-2 flex items-center justify-center gap-1" dir="ltr" aria-label={`امتیاز ${review.rating} از ۵`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            size={22}
            className={review.rating >= star ? "fill-amber-400 text-amber-400" : "text-border-light"}
          />
        ))}
      </div>
      <p className="text-sm font-bold text-text">نظر و امتیاز شما ثبت شد</p>
      {review.comment && (
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-text-secondary">{review.comment}</p>
      )}
      {review.createdAt && (
        <p className="mt-2 text-[11px] text-text-faint">{formatJalaliDate(review.createdAt)}</p>
      )}
    </div>
  );
}
