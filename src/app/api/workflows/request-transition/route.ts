import { NextRequest, NextResponse } from "next/server";
import { analyticsService } from "@/core/services/analyticsService";
import { transitionRequest, type RequestAction, type RequestStatus } from "@/core/workflows/requestStateMachine";
import type { Role } from "@/core/auth/rbac";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const currentStatus = body.currentStatus as RequestStatus;
    const action = body.action as RequestAction;
    const actorRole = (body.actorRole || "client") as Role;

    if (!currentStatus || !action) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "وضعیت فعلی و عملیات الزامی هستند" },
        { status: 400 }
      );
    }

    const result = transitionRequest(currentStatus, action, actorRole);

    if (!result.allowed) {
      return NextResponse.json(
        { success: false, message: result.message, data: result },
        { status: 403 }
      );
    }

    const reqId: string = body.requestId || "";
    // Track analytics for key transitions
    if (action === "publish") analyticsService.trackRequestCreated(reqId, body.categoryId || "");
    if (action === "select_specialist") analyticsService.trackOfferAccepted("", reqId);
    if (action === "confirm_payment") analyticsService.trackPaymentCompleted("", 0);
    if (action === "complete_service") analyticsService.trackServiceCompleted(reqId);

    return NextResponse.json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch {
    return NextResponse.json(
      { error: "WORKFLOW_ERROR", message: "خطا در پردازش تغییر وضعیت" },
      { status: 500 }
    );
  }
}
