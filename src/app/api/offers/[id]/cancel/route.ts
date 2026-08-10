import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { offers } from "@/db/schema";
import { getSpecialistProfileForUser, requireCallerUser } from "../../../_lib/slice";
import { logActivity } from "../../../_lib/activity";

// ─── CANCEL / WITHDRAW OFFER (SPECIALIST) ───────────────────────────────────
// POST /api/offers/[id]/cancel
//
// A specialist may withdraw their own PENDING offer before the customer
// decides. The DB partial unique index only guards pending/accepted rows,
// so withdrawing frees the slot for a new offer on the same request.

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "فقط متخصصین می‌توانند پیشنهاد را لغو کنند" },
      { status: 403 }
    );
  }

  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "حساب شما به پروفایل متخصص متصل نیست" },
      { status: 403 }
    );
  }

  const [offer] = await db
    .select()
    .from(offers)
    .where(eq(offers.id, id))
    .limit(1);
  if (!offer) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پیشنهاد یافت نشد" },
      { status: 404 }
    );
  }
  if (offer.specialistId !== profile.id) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این پیشنهاد متعلق به شما نیست" },
      { status: 403 }
    );
  }
  if (offer.status !== "pending") {
    return NextResponse.json(
      { error: "OFFER_LOCKED", message: "فقط پیشنهادهای در انتظار قابل لغو هستند" },
      { status: 409 }
    );
  }

  const now = new Date();
  const [updated] = await db
    .update(offers)
    .set({ status: "withdrawn", updatedAt: now })
    .where(eq(offers.id, id))
    .returning();

  await logActivity({
    userId: auth.callerUser.user.id,
    action: "offer_withdrawn",
    entityType: "offer",
    entityId: id,
    metadata: { requestId: offer.requestId },
  });

  return NextResponse.json({
    success: true,
    message: "پیشنهاد شما پس گرفته شد",
    data: {
      id: updated.id,
      status: updated.status,
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
