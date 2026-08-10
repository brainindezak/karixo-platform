import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { getCaller } from "../_lib/session";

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

  const caller = await getCaller(req);
  if (!caller) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "لطفا وارد شوید" },
      { status: 401 }
    );
  }

  // Validate rating (1–5) and comment; mirror the review form's own rules so
  // malformed submissions are rejected at the API boundary too.
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "امتیاز باید عددی بین ۱ تا ۵ باشد" },
      { status: 400 }
    );
  }
  const comment = String(body.comment || "").trim();
  if (comment.length < 3) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "متن نظر کوتاه است" },
      { status: 400 }
    );
  }
  if (!body.requestId || typeof body.requestId !== "string") {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
      { status: 400 }
    );
  }

  // Ownership: only the customer who owns the request may review it.
  // The request is resolved from PostgreSQL (single source of truth).
  const [request] = await db
    .select()
    .from(requests)
    .where(eq(requests.id, String(body.requestId)))
    .limit(1);
  if (!request) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "درخواست یافت نشد" },
      { status: 404 }
    );
  }
  const isStaff = ["admin", "super_admin"].includes(caller.role);
  if (!isStaff && request.userId !== caller.id) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "شما اجازه ثبت نظر برای این درخواست را ندارید" },
      { status: 403 }
    );
  }

  // The reviewed specialist must be the one actually selected for the
  // request — a client-supplied specialistId is never trusted.
  const selectedSpecialistId = request.selectedSpecialistId ?? undefined;
  if (!selectedSpecialistId) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "برای این درخواست متخصصی انتخاب نشده است" },
      { status: 400 }
    );
  }
  if (body.specialistId !== selectedSpecialistId) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "متخصص انتخابی با درخواست مطابقت ندارد" },
      { status: 400 }
    );
  }

  // Duplicate policy: one review per request.
  if (MOCK_REVIEWS.some((r) => (r as { requestId?: string }).requestId === body.requestId)) {
    return NextResponse.json(
      { error: "DUPLICATE_REVIEW", message: "شما قبلاً برای این درخواست نظر ثبت کرده‌اید" },
      { status: 409 }
    );
  }

  const newReview = {
    id: `rev_${Date.now()}`,
    ...body,
    specialistId: selectedSpecialistId,
    rating,
    comment,
    createdAt: new Date().toISOString(),
  };
  MOCK_REVIEWS.unshift(newReview);
  return NextResponse.json({ success: true, message: "نظر شما با موفقیت ثبت شد", data: newReview });
}
