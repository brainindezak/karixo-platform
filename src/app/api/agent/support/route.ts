import { NextRequest, NextResponse } from "next/server";
import { karixoAgent } from "@/core/agent/KarixoAgentCore";
import { getCaller } from "../../_lib/session";

export async function POST(req: NextRequest) {
  try {
    const { message, history } = await req.json();
    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "متن پیام الزامی است" },
        { status: 400 }
      );
    }

    const caller = await getCaller(req);
    const result = await karixoAgent.handleSupportChat({
      userId: caller?.id,
      message,
      history,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (err) {
    console.error("[api/agent/support] failed:", err);
    return NextResponse.json(
      { error: "AGENT_SUPPORT_ERROR", message: "خطا در پاسخگویی پشتیبان هوشمند" },
      { status: 500 }
    );
  }
}
