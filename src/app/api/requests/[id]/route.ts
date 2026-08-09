import { NextRequest, NextResponse } from "next/server";

const MOCK_DETAILS: Record<string, unknown> = {
  req_001: {
    id: "req_001",
    title: "تعمیر کولر گازی در تهران",
    description: "کولر گازی ال‌جی ۲۴۰۰۰ سرمایش ندارد. نیاز به شارژ گاز و سرویس کامل دارد. کولر روی دیوار طبقه دوم نصب شده و دسترسی از پشت‌بام امکان‌پذیر است.",
    categoryName: "تاسیسات",
    serviceName: "تعمیر کولر گازی",
    provinceName: "تهران",
    cityName: "تهران",
    address: "تهران، خیابان ولیعصر، پلاک ۱۲۳",
    budgetMin: 200000,
    budgetMax: 500000,
    status: "waiting_for_offers",
    offerCount: 3,
    isUrgent: true,
    attachments: [],
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    preferredDate: new Date(Date.now() + 86400000).toISOString(),
  },
  req_002: {
    id: "req_002",
    title: "نظافت منزل ۱۲۰ متری در کرج",
    description: "نظافت کامل منزل شامل اتاق‌ها، آشپزخانه، حمام و سرویس بهداشتی. ترجیحا با مواد شوینده باکیفیت.",
    categoryName: "نظافت و بهداشت",
    serviceName: "نظافت منزل",
    provinceName: "البرز",
    cityName: "کرج",
    address: "کرج، فردیس، خیابان اصلی",
    budgetMin: 300000,
    budgetMax: 600000,
    status: "offers_received",
    offerCount: 5,
    isUrgent: false,
    attachments: [],
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  req_003: {
    id: "req_003",
    title: "تعمیر موبایل شیائومی",
    description: "صفحه نمایش گوشی شکسته و نیاز به تعویض دارد. مدل Redmi Note 12.",
    categoryName: "دیجیتال و کامپیوتر",
    serviceName: "تعمیر موبایل",
    provinceName: "تهران",
    cityName: "تهران",
    budgetMin: 800000,
    budgetMax: 1500000,
    status: "specialist_selected",
    offerCount: 4,
    isUrgent: false,
    attachments: [],
    selectedSpecialistId: "spc_001",
    selectedOfferId: "off_001",
    selectedOffer: {
      id: "off_001",
      price: 950000,
      estimatedDays: 2,
      specialistName: "رضا احمدی",
      specialistPhone: "09123456780",
    },
    createdAt: new Date(Date.now() - 172800000).toISOString(),
  },
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const request = MOCK_DETAILS[id];

  if (!request) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "درخواست یافت نشد" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data: request });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const existing = MOCK_DETAILS[id] as Record<string, unknown> | undefined;

  if (!existing) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "درخواست یافت نشد" },
      { status: 404 }
    );
  }

  MOCK_DETAILS[id] = { ...existing, ...body, updatedAt: new Date().toISOString() };

  return NextResponse.json({
    success: true,
    message: "درخواست با موفقیت به‌روز شد",
    data: MOCK_DETAILS[id],
  });
}
