import { NextRequest, NextResponse } from "next/server";
import { aiService } from "@/core/services/aiService";

export async function POST(req: NextRequest) {
  try {
    const { description } = await req.json();
    if (!description || String(description).trim().length < 5) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شرح درخواست برای تحلیل کافی نیست" },
        { status: 400 }
      );
    }
    const predictions = await aiService.predictCategory(description);
    return NextResponse.json({
      success: true,
      data: predictions,
      message: predictions.length > 0 ? "دسته‌بندی‌های پیشنهادی آماده است" : "دسته‌بندی مناسبی یافت نشد",
    });
  } catch {
    return NextResponse.json(
      { error: "AI_ERROR", message: "خطا در تحلیل هوشمند درخواست" },
      { status: 500 }
    );
  }
}
