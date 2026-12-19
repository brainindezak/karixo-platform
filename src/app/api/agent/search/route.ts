import { NextRequest, NextResponse } from "next/server";
import { karixoAgent } from "@/core/agent/KarixoAgentCore";
import { requireMarketplaceClient } from "../../_lib/slice";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireMarketplaceClient(req);
    if (!auth.ok) return auth.res;
    const { query } = await req.json();
    if (!query || typeof query !== "string" || query.trim().length === 0) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "متن جستجو الزامی است" },
        { status: 400 }
      );
    }

    // Marketplace discovery is limited to authenticated customer sessions.
    const callerId = auth.callerUser.user.id;
    const limited = await enforceRateLimit(req, "agent:search", RATE_LIMITS.agentSearch, callerId);
    if (limited) return limited;

    const result = await karixoAgent.parseAndSearch(query, callerId);

    return NextResponse.json({
      success: true,
      message: "نتایج جستجوی هوشمند آماده است",
      data: result,
    });
  } catch (err) {
    console.error("[api/agent/search] failed:", err);
    return NextResponse.json(
      { error: "AGENT_SEARCH_ERROR", message: "خطا در پردازش جستجوی هوشمند" },
      { status: 500 }
    );
  }
}
