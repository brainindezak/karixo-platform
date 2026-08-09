import { NextRequest, NextResponse } from "next/server";

const MOCK_REVIEWS = [
  { id: "rev_1", specialistId: "spc_001", specialistName: "حسین رضایی", reviewerName: "علی محمدی", rating: 5, comment: "متخصص بسیار حرفه‌ای. کار در زمان مقرر و با کیفیت بالا انجام شد. حتما دوباره سفارش می‌دم.", createdAt: new Date(Date.now() - 86400000).toISOString() },
  { id: "rev_2", specialistId: "spc_001", specialistName: "حسین رضایی", reviewerName: "مریم حسینی", rating: 4, comment: "خدمات خوب بود، کمی دیرتر از موعد آمدند ولی در کل راضی بودم.", createdAt: new Date(Date.now() - 259200000).toISOString() },
  { id: "rev_3", specialistId: "spc_002", specialistName: "مهدی کریمی", reviewerName: "احمد کریمی", rating: 5, comment: "تیم بسیار منظم و کاربلد. خانه من مثل روز اول شد!", createdAt: new Date(Date.now() - 172800000).toISOString() },
];

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const specialistId = url.searchParams.get("specialistId");
  let results = [...MOCK_REVIEWS];
  if (specialistId) results = results.filter((r) => r.specialistId === specialistId);
  return NextResponse.json({ success: true, data: results });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const newReview = {
    id: `rev_${Date.now()}`,
    ...body,
    createdAt: new Date().toISOString(),
  };
  MOCK_REVIEWS.unshift(newReview);
  return NextResponse.json({ success: true, message: "نظر شما با موفقیت ثبت شد", data: newReview });
}
