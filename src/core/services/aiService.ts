// ─── KARIXO AI-READY SERVICE ──────────────────────────────────────────────
// Provider-independent interface for future AI features with complete 25-category coverage.

export interface CategoryPrediction {
  categoryId: string;
  serviceName?: string;
  confidence: number;
  reason: string;
}

export interface PriceEstimate {
  min: number;
  max: number;
  suggested: number;
  confidence: number;
  factors: string[];
}

class AiService {
  async predictCategory(description: string): Promise<CategoryPrediction[]> {
    const text = description.toLowerCase();
    const rules = [
      { keywords: ["کولر", "پکیج", "لوله", "آبگرمکن", "شوفاژ", "تاسیسات"], categoryId: "facilities", serviceName: "تاسیسات" },
      { keywords: ["بنایی", "نقاشی", "کناف", "گچ", "کاشی", "بازسازی"], categoryId: "building-repair", serviceName: "ساختمان" },
      { keywords: ["یخچال", "لباسشویی", "تلویزیون", "جاروبرقی", "لوازم خانگی"], categoryId: "home-electronics", serviceName: "لوازم خانگی" },
      { keywords: ["نظافت", "تمیز", "قالی", "مبل", "راه‌پله", "شستشو"], categoryId: "cleaning", serviceName: "نظافت" },
      { keywords: ["اسباب کشی", "باربری", "وانت", "پیک"], categoryId: "transport", serviceName: "حمل و نقل" },
      { keywords: ["خودرو", "ماشین", "مکانیک", "لاستیک", "صافکاری"], categoryId: "auto", serviceName: "خودرو" },
      { keywords: ["موبایل", "لپ‌تاپ", "سایت", "کامپیوتر", "برنامه‌نویسی"], categoryId: "digital", serviceName: "دیجیتال" },
      { keywords: ["آرایش", "مو", "پوست", "میکاپ", "ناخن"], categoryId: "beauty", serviceName: "زیبایی" },
      { keywords: ["تدریس", "معلم", "کنکور", "زبان", "آموزش"], categoryId: "education", serviceName: "آموزش" },
      { keywords: ["پرستار", "سالمند", "کودک", "تزریقات", "فیزیوتراپی"], categoryId: "health-care", serviceName: "سلامت" },
      { keywords: ["وکیل", "حقوقی", "حسابدار", "مالیات", "قرارداد"], categoryId: "professional-services", serviceName: "خدمات حقوقی و مالی" },
      { keywords: ["عروسی", "جشن", "تولد", "کترینگ", "تالار"], categoryId: "events", serviceName: "تشریفات" },
      { keywords: ["عکاسی", "فیلمبرداری", "آتلیه", "تدوین"], categoryId: "photography", serviceName: "عکاسی" },
      { keywords: ["کابینت", "کمد", "نجاری", "دکوراسیون"], categoryId: "carpentry", serviceName: "نجاری" },
      { keywords: ["باغبانی", "فضای سبز", "هرس", "درخت", "چمن"], categoryId: "gardening", serviceName: "باغبانی" },
      { keywords: ["دوربین", "دزدگیر", "قفل", "امنیت"], categoryId: "security", serviceName: "حفاظت" },
      { keywords: ["لوگو", "گرافیک", "طراحی", "پوستر"], categoryId: "design-art", serviceName: "طراحی و هنر" },
      { keywords: ["مربی", "بدنسازی", "فیتنس", "یوگا"], categoryId: "fitness", serviceName: "ورزش" },
      { keywords: ["سگ", "گربه", "دامپزشک", "پت"], categoryId: "pet-care", serviceName: "حیوانات خانگی" },
      { keywords: ["خیاطی", "دوخت", "لباس", "رومبلی"], categoryId: "tailoring", serviceName: "خیاطی" },
      { keywords: ["تراشکاری", "جوشکاری صنعتی", "دستگاه صنعتی"], categoryId: "industrial", serviceName: "صنعتی" },
      { keywords: ["اجاره خانه", "خرید آپارتمان", "زمین", "املاک"], categoryId: "real-estate", serviceName: "املاک" },
      { keywords: ["تور", "هتل", "بلیط", "سفر"], categoryId: "tourism", serviceName: "گردشگری" },
      { keywords: ["آشپز", "شیرینی", "کیک", "غذا"], categoryId: "food", serviceName: "غذا و نوشیدنی" },
      { keywords: ["موسیقی زنده", "دی جی", "سرگرمی"], categoryId: "entertainment", serviceName: "سرگرمی" },
    ];

    return rules
      .map((rule) => {
        const matches = rule.keywords.filter((k) => text.includes(k)).length;
        return {
          categoryId: rule.categoryId,
          serviceName: rule.serviceName,
          confidence: Math.min(0.95, matches * 0.28),
          reason: matches > 0 ? `بر اساس کلمات کلیدی: ${rule.keywords.filter((k) => text.includes(k)).join("، ")}` : "",
        };
      })
      .filter((p) => p.confidence > 0)
      .sort((a, b) => b.confidence - a.confidence);
  }

  async estimatePrice(input: {
    categoryId: string;
    description: string;
    city?: string;
  }): Promise<PriceEstimate> {
    const base: Record<string, [number, number]> = {
      facilities: [450000, 1850000],
      "building-repair": [1200000, 14500000],
      "home-electronics": [350000, 2400000],
      cleaning: [380000, 1400000],
      transport: [650000, 4500000],
      auto: [500000, 6500000],
      digital: [3500000, 28000000],
      beauty: [300000, 3800000],
      education: [250000, 1200000],
      "health-care": [400000, 2200000],
      "professional-services": [1500000, 18000000],
      events: [2000000, 25000000],
      photography: [1800000, 12000000],
      carpentry: [1400000, 16000000],
      gardening: [450000, 3800000],
      security: [850000, 7500000],
      "design-art": [1200000, 8500000],
      fitness: [400000, 2500000],
      "pet-care": [300000, 1800000],
      tailoring: [350000, 3200000],
      industrial: [2500000, 35000000],
      "real-estate": [1000000, 15000000],
      tourism: [1500000, 22000000],
      food: [500000, 6000000],
      entertainment: [1500000, 14000000],
    };

    // HONESTY: this is a HEURISTIC estimate from a static per-category price
    // table plus an urgency multiplier — no transaction history, no ML and
    // no geographic model are involved (yet). The factors below say exactly
    // that, and the confidence reflects a rough heuristic, not a model
    // score. When a real pricing model is connected, this method is the
    // single seam to replace.
    const [min, max] = base[input.categoryId] || [500000, 3000000];
    const urgentFactor = input.description.includes("فوری") ? 1.25 : 1;
    const adjustedMin = Math.round(min * urgentFactor);
    const adjustedMax = Math.round(max * urgentFactor);

    return {
      min: adjustedMin,
      max: adjustedMax,
      suggested: Math.round((adjustedMin + adjustedMax) / 2),
      // Heuristic band — deliberately modest; never presented as ML output.
      confidence: 0.5,
      factors: [
        "بازه قیمت پایه دسته‌بندی",
        urgentFactor > 1 ? "ضریب فوریت" : "",
        "برآورد تقریبی — قیمت نهایی با توافق شما و متخصص تعیین می‌شود",
      ].filter(Boolean),
    };
  }
}

export const aiService = new AiService();
