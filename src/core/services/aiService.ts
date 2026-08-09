// ─── KARIXO AI-READY SERVICE ──────────────────────────────────────────────
// Provider-independent interface for future AI features.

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
    // Mock deterministic keyword model. Replace with provider API later.
    const text = description.toLowerCase();
    const rules = [
      { keywords: ["کولر", "پکیج", "لوله", "آبگرمکن"], categoryId: "facilities", serviceName: "تاسیسات" },
      { keywords: ["نظافت", "تمیز", "قالی", "راه‌پله"], categoryId: "cleaning", serviceName: "نظافت" },
      { keywords: ["موبایل", "لپ‌تاپ", "سایت", "کامپیوتر"], categoryId: "digital", serviceName: "دیجیتال" },
      { keywords: ["خودرو", "ماشین", "مکانیک", "لاستیک"], categoryId: "auto", serviceName: "خودرو" },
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
      facilities: [250000, 900000],
      cleaning: [300000, 1200000],
      digital: [500000, 2500000],
      auto: [400000, 3000000],
      "building-repair": [800000, 8000000],
    };
    const [min, max] = base[input.categoryId] || [200000, 1500000];
    const urgentFactor = input.description.includes("فوری") ? 1.25 : 1;
    const adjustedMin = Math.round(min * urgentFactor);
    const adjustedMax = Math.round(max * urgentFactor);
    return {
      min: adjustedMin,
      max: adjustedMax,
      suggested: Math.round((adjustedMin + adjustedMax) / 2),
      confidence: 0.72,
      factors: ["دسته‌بندی خدمات", "قیمت‌های بازار", "پیچیدگی شرح درخواست", input.city ? "شهر انتخابی" : ""].filter(Boolean),
    };
  }
}

export const aiService = new AiService();
