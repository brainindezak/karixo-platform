import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { analyticsService } from "@/core/services/analyticsService";
import { transitionRequest, type RequestAction, type RequestStatus } from "@/core/workflows/requestStateMachine";
import { requireCallerUser } from "../../_lib/slice";
import { notificationService } from "@/services/notification/notification-service";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCallerUser(req);
    if (!auth.ok) return auth.res;

    const body = await req.json();
    const currentStatus = body.currentStatus as RequestStatus;
    const action = body.action as RequestAction;

    if (!currentStatus || !action) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "وضعیت فعلی و عملیات الزامی هستند" },
        { status: 400 }
      );
    }

    // The actor role comes from the database user — never from the request
    // body (M4 guarantee: no actor-role spoofing).
    const result = transitionRequest(currentStatus, action, auth.callerUser.user.role);

    if (!result.allowed) {
      return NextResponse.json(
        { success: false, message: result.message, data: result },
        { status: 403 }
      );
    }

    const reqId: string = body.requestId || "";

    // Persist the new status in PostgreSQL so refreshes and other users see
    // it (the source of truth for the request slice).
    if (reqId) {
      await db
        .update(requests)
        .set({ status: result.nextStatus, updatedAt: new Date() })
        .where(eq(requests.id, reqId));
    }

    // Track analytics for key transitions
    if (action === "publish") analyticsService.trackRequestCreated(reqId, body.categoryId || "");
    if (action === "select_specialist") analyticsService.trackOfferAccepted("", reqId);
    if (action === "confirm_payment") analyticsService.trackPaymentCompleted("", 0);
    if (action === "complete_service") analyticsService.trackServiceCompleted(reqId);

    // Customer notifications for lifecycle events (non-fatal).
    if (reqId) {
      const [req] = await db.select().from(requests).where(eq(requests.id, reqId)).limit(1);
      if (req) {
        if (action === "start_service") {
          await notificationService.send({
            userId: req.userId,
            type: "request",
            title: "پروژه شما آغاز شد",
            body: "متخصص کار روی پروژه شما را شروع کرد",
            link: `/client/requests/${reqId}`,
          });
        }
        if (action === "complete_service") {
          await notificationService.send({
            userId: req.userId,
            type: "request",
            title: "پروژه تکمیل شد",
            body: "متخصص پایان کار را اعلام کرد. لطفا تایید کنید و نظر بدهید.",
            link: `/client/requests/${reqId}`,
          });
        }
      }
    }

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
