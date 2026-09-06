import { NextRequest, NextResponse } from "next/server";
import { askLivingAiAgent } from "@/core/agent/realAiAgent";
import { requireCallerUser } from "../../_lib/slice";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";

// ─── AGENT SUPPORT (P1) ────────────────────────────────────────────────────
// Authenticated AI support assistant.
//
// FORENSIC FIX (audit round 3): the previous version was an unauthenticated
// public endpoint that called the real OpenAI/Groq/etc. API. With only
// 15/min per IP a 100-IP botnet drove 90k AI calls/min through the
// platform, with the bill landing on the operator. Now requires a session.
// Anonymous discovery still works through the public marketing endpoints;
// the support assistant is an authenticated, billable product surface.
export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const { message, history } = await req.json();
    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "متن پیام الزامی است" },
        { status: 400 }
      );
    }

    const limited = await enforceRateLimit(req, "agent:support", RATE_LIMITS.agentSupport, auth.callerUser.user.id);
    if (limited) return limited;

    const result = await askLivingAiAgent({
      userId: auth.callerUser.user.id,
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
