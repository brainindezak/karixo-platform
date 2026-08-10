import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { analyticsService } from "@/core/services/analyticsService";
import { transitionRequest, type RequestAction, type RequestStatus } from "@/core/workflows/requestStateMachine";
import { getSpecialistProfileForUser, requireCallerUser } from "../../_lib/slice";
import { notificationService } from "@/services/notification/notification-service";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCallerUser(req);
    if (!auth.ok) return auth.res;

    const body = await req.json();
    const currentStatus = body.currentStatus as RequestStatus;
    const action = body.action as RequestAction;
    const reqId: string = body.requestId || "";

    if (!currentStatus || !action) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "وضعیت فعلی و عملیات الزامی هستند" },
        { status: 400 }
      );
    }
    if (!reqId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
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

    // ── OWNERSHIP GATE (security pass) ────────────────────────────────────
    // The request is resolved from PostgreSQL and the caller must actually
    // be allowed to act on THIS request:
    //   - client   → only the request owner
    //   - specialist → only the SELECTED specialist of the request
    //   - staff    → any request
    // Without this, any client could cancel someone else's request and any
    // specialist could start/complete a project they were never assigned to.
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, reqId))
      .limit(1);
    if (!request) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "درخواست یافت نشد" },
        { status: 404 }
      );
    }

    const role = auth.callerUser.user.role;
    const isStaff = ["admin", "super_admin"].includes(role);

    if (role === "client" && !isStaff && request.userId !== auth.callerUser.user.id) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" },
        { status: 403 }
      );
    }

    if (role === "specialist" && !isStaff) {
      const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
      const isSelected = profile && request.selectedSpecialistId === profile.id;
      if (!isSelected) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "شما متخصص منتخب این پروژه نیستید" },
          { status: 403 }
        );
      }
    }

    // State consistency: the caller's currentStatus must match the persisted
    // status (prevents racing/stale transitions from silently overwriting).
    if (request.status !== currentStatus) {
      return NextResponse.json(
        { error: "STATE_CONFLICT", message: "وضعیت درخواست تغییر کرده است؛ صفحه را به‌روزرسانی کنید" },
        { status: 409 }
      );
    }

    // Persist the new status in PostgreSQL so refreshes and other users see
    // it (the source of truth for the request slice).
    await db
      .update(requests)
      .set({ status: result.nextStatus, updatedAt: new Date() })
      .where(eq(requests.id, reqId));

    // Track analytics for key transitions
    if (action === "publish") analyticsService.trackRequestCreated(reqId, body.categoryId || "");
    if (action === "select_specialist") analyticsService.trackOfferAccepted("", reqId);
    if (action === "confirm_payment") analyticsService.trackPaymentCompleted("", 0);
    if (action === "complete_service") analyticsService.trackServiceCompleted(reqId);

    // Customer notifications for lifecycle events (non-fatal).
    if (action === "start_service") {
      await notificationService.send({
        userId: request.userId,
        type: "request",
        title: "پروژه شما آغاز شد",
        body: "متخصص کار روی پروژه شما را شروع کرد",
        link: `/client/requests/${reqId}`,
      });
    }
    if (action === "complete_service") {
      await notificationService.send({
        userId: request.userId,
        type: "request",
        title: "پروژه تکمیل شد",
        body: "متخصص پایان کار را اعلام کرد. لطفا تایید کنید و نظر بدهید.",
        link: `/client/requests/${reqId}`,
      });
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
