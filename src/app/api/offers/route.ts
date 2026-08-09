import { NextRequest, NextResponse } from "next/server";

const MOCK_OFFERS = [
  {
    id: "off_001",
    requestId: "req_001",
    specialistId: "spc_001",
    specialistName: "حسین رضایی",
    specialistRating: 4.7,
    price: 350000,
    estimatedDays: 1,
    description: "سرویس کامل کولر گازی شامل شارژ گاز، شستشوی پنل و کندانسور، بررسی کامل فنی. ۶ ماه گارانتی.",
    status: "pending",
    createdAt: new Date(Date.now() - 1800000).toISOString(),
  },
  {
    id: "off_002",
    requestId: "req_001",
    specialistId: "spc_004",
    specialistName: "امیر حسینی",
    specialistRating: 4.3,
    price: 280000,
    estimatedDays: 1,
    description: "شارژ گاز و سرویس کولر گازی. یک سال گارانتی تعویض قطعات.",
    status: "pending",
    createdAt: new Date(Date.now() - 900000).toISOString(),
  },
  {
    id: "off_003",
    requestId: "req_001",
    specialistId: "spc_005",
    specialistName: "سعید مرادی",
    specialistRating: 4.8,
    price: 420000,
    estimatedDays: 1,
    description: "سرویس تخصصی کولر گازی با قطعات اصلی. شامل تست کامل، شارژ گاز، شستشوی کامل. ارسال سریع.",
    status: "pending",
    createdAt: new Date(Date.now() - 600000).toISOString(),
  },
  {
    id: "off_004",
    requestId: "req_002",
    specialistId: "spc_002",
    specialistName: "مهدی کریمی",
    specialistRating: 4.9,
    price: 450000,
    estimatedDays: 1,
    description: "نظافت کامل منزل با مواد شوینده باکیفیت. تیم ۲ نفره. شامل نظافت آشپزخانه، سرویس‌ها، اتاق‌ها و پذیرایی.",
    status: "pending",
    createdAt: new Date(Date.now() - 3600000).toISOString(),
  },
];

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const requestId = url.searchParams.get("requestId");
  const specialistId = url.searchParams.get("specialistId");

  let results = [...MOCK_OFFERS];
  if (requestId) results = results.filter((o) => o.requestId === requestId);
  if (specialistId) results = results.filter((o) => o.specialistId === specialistId);

  return NextResponse.json({ success: true, data: { offers: results } });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const newOffer = {
      id: `off_${Date.now()}`,
      ...body,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    MOCK_OFFERS.unshift(newOffer);

    return NextResponse.json({
      success: true,
      message: "پیشنهاد شما با موفقیت ثبت شد",
      data: newOffer,
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات پیشنهاد معتبر نیست" },
      { status: 400 }
    );
  }
}
