import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import { createNotification } from "../_lib/notify";
import { logActivity } from "../_lib/activity";
import { checkServiceEligibility } from "@/core/trust/qualification-db";
import { isIdentityApproved } from "@/core/trust/identityStatus";
import {
  fetchOffersForCaller,
  getSpecialistProfileForUser,
  requireCallerUser,
} from "../_lib/slice";

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const url = new URL(req.url);
  const result = await fetchOffersForCaller(auth.callerUser, {
    requestId: url.searchParams.get("requestId") ?? undefined,
    specialistId: url.searchParams.get("specialistId") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  });

  if ("error" in result) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status }
    );
  }

  return NextResponse.json({ success: true, data: { offers: result.offers } });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();

    // Only specialists can create offers.
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "فقط متخصصین می‌توانند پیشنهاد ثبت کنند" },
        { status: 403 }
      );
    }

    // Specialist identity is resolved from the session's DB record — a
    // client-supplied specialistId is never trusted.
    const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
    if (!profile) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "حساب شما به پروفایل متخصص متصل نیست" },
        { status: 403 }
      );
    }

    // Verification gate (trust pass): only identity-verified specialists may
    // bid. A pending/not-started/rejected/suspended profile cannot create
    // offers — the marketplace protects clients from unvetted bidders.
    if (!isIdentityApproved(profile.verificationStatus)) {
      return NextResponse.json(
        {
          error: "VERIFICATION_REQUIRED",
          message:
            "برای ثبت پیشنهاد باید احراز هویت شما توسط تیم کاریکسو تایید شود. پس از تایید می‌توانید پیشنهاد دهید.",
        },
        { status: 403 }
      );
    }

    // Input validation (same rules as the previous layer).
    const price = Number(body.price);
    const estimatedDays = Number(body.estimatedDays) || 1;
    if (!Number.isFinite(price) || price < 10000 || price > 1000000000) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "قیمت پیشنهاد نامعتبر است" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(estimatedDays) || estimatedDays < 1 || estimatedDays > 365) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "زمان انجام باید بین ۱ تا ۳۶۵ روز باشد" },
        { status: 400 }
      );
    }
    if (!body.description || String(body.description).trim().length < 10) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "توضیحات پیشنهاد باید حداقل ۱۰ کاراکتر باشد" },
        { status: 400 }
      );
    }
    if (!body.requestId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    // Optional attachments: URLs produced by the global upload endpoint.
    const attachments = Array.isArray(body.attachments)
      ? body.attachments
          .map((a: unknown) => String(a).trim())
          .filter((a: string) => a.startsWith("/mock-storage/") || a.startsWith("https://") || a.startsWith("http://"))
          .slice(0, 10)
      : [];

    // The request must exist and be open for offers.
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, String(body.requestId)))
      .limit(1);
    if (!request) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "درخواست یافت نشد" },
        { status: 404 }
      );
    }
    if (!["waiting_for_offers", "offers_received"].includes(request.status)) {
      return NextResponse.json(
        { error: "REQUEST_CLOSED", message: "این درخواست دیگر امکان دریافت پیشنهاد ندارد" },
        { status: 409 }
      );
    }

    // ── Per-service qualification gate (identity ≠ qualification) ──────────
    // The identity gate above answers "who you are"; this gate answers "may
    // you do THIS service". The qualification is resolved server-side from
    // specialist_service_qualifications — a client-supplied badge or
    // verification flag is never trusted here. Requests without a service
    // (generic) remain gated by identity only.
    if (request.serviceId) {
      const serviceEligibility = await checkServiceEligibility(db, {
        specialistId: profile.id,
        // Identity gate above already passed for the caller's profile.
        identityApproved: true,
        serviceId: request.serviceId,
      });
      if (!serviceEligibility.allowed) {
        return NextResponse.json(
          {
            error:
              serviceEligibility.code === "LICENSE_REQUIRED"
                ? "LICENSE_REQUIRED"
                : "QUALIFICATION_REQUIRED",
            message: serviceEligibility.messageFa,
          },
          { status: 403 }
        );
      }
    }

    const newOffer = {
      id: `off_${Date.now()}`,
      requestId: request.id,
      specialistId: profile.id,
      userId: auth.callerUser.user.id,
      price: price.toFixed(2),
      estimatedDays,
      description: String(body.description).trim(),
      attachments,
      status: "pending" as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    try {
      const [inserted] = await db.insert(offers).values(newOffer).returning();

      // Notify the request owner that a new offer arrived.
      await createNotification({
        userId: request.userId,
        type: "offer",
        title: "پیشنهاد جدید دریافت شد",
        body: `متخصص ${auth.callerUser.user.firstName ?? ""} ${auth.callerUser.user.lastName ?? ""} برای درخواست «${request.title}» پیشنهاد ارسال کرد`,
        link: `/client/requests/${request.id}`,
      });
      await logActivity({
        userId: auth.callerUser.user.id,
        action: "offer_created",
        entityType: "offer",
        entityId: inserted.id,
        metadata: { requestId: request.id, price },
      });

      return NextResponse.json({
        success: true,
        message: "پیشنهاد شما با موفقیت ثبت شد",
        data: {
          ...inserted,
          price: Number(inserted.price),
          specialistName: `${auth.callerUser.user.firstName ?? ""} ${auth.callerUser.user.lastName ?? ""}`.trim(),
        },
      });
    } catch (err) {
      // The DB partial unique index backstops the application-level duplicate
      // check (race-safe): one active offer per specialist per request.
      // Drizzle wraps pg errors — the SQLSTATE code lives on err.cause.
      const dbErr = err as { code?: string; cause?: { code?: string } };
      const isUniqueViolation = dbErr.code === "23505" || dbErr.cause?.code === "23505";
      if (isUniqueViolation) {
        return NextResponse.json(
          { error: "DUPLICATE_OFFER", message: "شما قبلاً برای این درخواست پیشنهاد ثبت کرده‌اید" },
          { status: 409 }
        );
      }
      throw err;
    }
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات پیشنهاد معتبر نیست" },
      { status: 400 }
    );
  }
}
