import { NextRequest, NextResponse } from "next/server";
import { askLivingAiAgent } from "@/core/agent/realAiAgent";
import { getCaller } from "../../_lib/session";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";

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

    // Public endpoint (works before signup) — bound the cost per caller.
    const limited = await enforceRateLimit(req, "agent:support", RATE_LIMITS.agentSupport, caller?.id);
    if (limited) return limited;

    const result = await askLivingAiAgent({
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
      { error: "AGENT_SUPPORT_ERROR", message: "خطا در پردازش پشتیبان هوشمند" },
      { status: 500 }
    );
  }
}
