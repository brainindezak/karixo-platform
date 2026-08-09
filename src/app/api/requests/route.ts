import { NextRequest, NextResponse } from "next/server";

// Mock data store
const MOCK_REQUESTS: Record<string, unknown>[] = [
  {
    id: "req_001",
    userId: "usr_client_1",
    clientId: "cli_001",
    title: "تعمیر کولر گازی در تهران",
    description: "کولر گازی ال‌جی ۲۴۰۰۰ سرمایش ندارد. نیاز به شارژ گاز و سرویس کامل دارد.",
    categoryId: "cat_facilities",
    categoryName: "تاسیسات",
    serviceId: "svc_ac_repair",
    serviceName: "تعمیر کولر گازی",
    provinceId: "prv_tehran",
    provinceName: "تهران",
    cityId: "cty_tehran",
    cityName: "تهران",
    budgetMin: 200000,
    budgetMax: 500000,
    status: "waiting_for_offers",
    offerCount: 3,
    isUrgent: true,
    attachments: [],
    createdAt: new Date(Date.now() - 3600000).toISOString(),
  },
  {
    id: "req_002",
    userId: "usr_client_1",
    clientId: "cli_001",
    title: "نظافت منزل ۱۲۰ متری در کرج",
    description: "نظافت کامل منزل شامل اتاق‌ها، آشپزخانه، حمام و سرویس بهداشتی",
    categoryId: "cat_cleaning",
    categoryName: "نظافت و بهداشت",
    serviceId: "svc_home_cleaning",
    serviceName: "نظافت منزل",
    provinceId: "prv_alborz",
    provinceName: "البرز",
    cityId: "cty_karaj",
    cityName: "کرج",
    budgetMin: 300000,
    budgetMax: 600000,
    status: "offers_received",
    offerCount: 5,
    isUrgent: false,
    attachments: [],
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: "req_003",
    userId: "usr_client_1",
    clientId: "cli_001",
    title: "تعمیر موبایل شیائومی",
    description: "صفحه نمایش گوشی شکسته و نیاز به تعویض دارد. مدل Redmi Note 12",
    categoryId: "cat_digital",
    categoryName: "دیجیتال و کامپیوتر",
    serviceId: "svc_phone_repair",
    serviceName: "تعمیر موبایل",
    provinceId: "prv_tehran",
    provinceName: "تهران",
    cityId: "cty_tehran",
    cityName: "تهران",
    budgetMin: 800000,
    budgetMax: 1500000,
    status: "specialist_selected",
    offerCount: 4,
    isUrgent: false,
    attachments: [],
    selectedSpecialistId: "spc_001",
    selectedOfferId: "off_001",
    createdAt: new Date(Date.now() - 172800000).toISOString(),
  },
];

const MOCK_SPECIALISTS = [
  {
    id: "spc_001",
    userId: "usr_specialist_1",
    firstName: "حسین",
    lastName: "رضایی",
    avatarUrl: null,
    rating: 4.7,
    totalReviews: 128,
    completedJobs: 230,
    verificationStatus: "approved",
    skills: ["تعمیر کولر گازی", "تعمیر کولر آبی", "نصب کولر"],
    isAvailable: true,
  },
  {
    id: "spc_002",
    userId: "usr_spc_2",
    firstName: "مهدی",
    lastName: "کریمی",
    avatarUrl: null,
    rating: 4.9,
    totalReviews: 340,
    completedJobs: 560,
    verificationStatus: "approved",
    skills: ["نظافت منزل", "قالیشویی", "نظافت اداری"],
    isAvailable: true,
  },
  {
    id: "spc_003",
    userId: "usr_spc_3",
    firstName: "رضا",
    lastName: "احمدی",
    avatarUrl: null,
    rating: 4.5,
    totalReviews: 85,
    completedJobs: 142,
    verificationStatus: "approved",
    skills: ["تعمیر موبایل", "تعمیر لپ‌تاپ"],
    isAvailable: true,
  },
];

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search");
  const categoryId = url.searchParams.get("categoryId");

  let results = [...MOCK_REQUESTS];

  if (status) {
    results = results.filter((r) => r.status === status);
  }
  if (categoryId) {
    results = results.filter((r) => r.categoryId === categoryId);
  }
  if (search) {
    const q = search.toLowerCase();
    results = results.filter(
      (r) =>
        (r.title as string).toLowerCase().includes(q) ||
        (r.description as string).toLowerCase().includes(q)
    );
  }

  return NextResponse.json({
    success: true,
    data: { requests: results, total: results.length },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const newRequest = {
      id: `req_${Date.now()}`,
      ...body,
      status: "created",
      offerCount: 0,
      createdAt: new Date().toISOString(),
    };
    MOCK_REQUESTS.unshift(newRequest);

    return NextResponse.json({
      success: true,
      message: "درخواست با موفقیت ثبت شد",
      data: newRequest,
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات درخواست معتبر نیست" },
      { status: 400 }
    );
  }
}
