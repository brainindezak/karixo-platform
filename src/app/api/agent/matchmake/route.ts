import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { karixoAgent } from "@/core/agent/KarixoAgentCore";

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const { requestId } = await req.json();
    if (!requestId || typeof requestId !== "string") {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    const result = await karixoAgent.matchmakeRequest(requestId);

    return NextResponse.json({
      success: true,
      message: `تطبیق هوشمند انجام شد: ${result.matchedCount} متخصص واجد شرایط مطلع شدند`,
      data: result,
    });
  } catch (err) {
    console.error("[api/agent/matchmake] failed:", err);
    return NextResponse.json(
      { error: "MATCHMAKING_ERROR", message: "خطا در تطبیق خودکار متخصصین" },
      { status: 500 }
    );
  }
}
