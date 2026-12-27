"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { authHeaders } from "@/components/auth/session";
import {
  ReviewForm,
  ReviewSubmittedNotice,
  type SubmittedReview,
} from "@/components/reviews/ReviewForm";

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [specialistName, setSpecialistName] = useState<string | null>(null);
  const [existingReview, setExistingReview] = useState<SubmittedReview | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetch(`/api/requests/${id}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setSpecialistName(data.data.selectedOffer?.specialistName || "متخصص کاریکسو");
        } else {
          setLoadError(true);
        }
      })
      .catch(() => setLoadError(true));

    fetch(`/api/reviews?requestId=${encodeURIComponent(id)}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          const r = data.data[0];
          setExistingReview({
            id: r.id,
            rating: r.rating,
            comment: r.comment,
            createdAt: r.createdAt,
          });
        }
      })
      .catch(() => undefined);
  }, [id]);

  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref={`/client/requests/${id}`}
          backLabel="بازگشت به درخواست"
          title="ثبت نظر و امتیاز پایان کار"
        />

        {loadError && (
          <Alert tone="danger">
            امکان دریافت اطلاعات درخواست وجود نداشت — مطمئن شوید متخصص برای این پروژه انتخاب شده است
          </Alert>
        )}

        <div className="surface-card p-6 sm:p-8">
          {existingReview ? (
            <ReviewSubmittedNotice review={existingReview} />
          ) : (
            <ReviewForm
              requestId={id}
              specialistName={specialistName}
              onSubmitted={() => {
                setTimeout(() => router.push(`/client/requests/${id}`), 800);
              }}
            />
          )}
        </div>
      </div>
    </AppPage>
  );
}
