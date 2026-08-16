import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { verificationDocuments, verificationEvents, specialistProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireCallerUser } from "../../../_lib/slice";

// ─── ADMIN VERIFICATION REVIEW — RBAC PROTECTED + AUDIT LOGGED ───────────

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (!["admin","super_admin","moderator"].includes(auth.callerUser.user.role)) {
    return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی ادمین لازم است" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const { documentId, action, reason } = body as { documentId: string; action: "approve" | "reject"; reason?: string };

  if (!documentId || !action) {
    return NextResponse.json({ error: "VALIDATION", message: "documentId و action الزامی" }, { status: 400 });
  }
  if (!reason && action === "reject") {
    return NextResponse.json({ error: "VALIDATION", message: "برای رد، دلیل الزامی است" }, { status: 400 });
  }

  const [doc] = await db.select().from(verificationDocuments).where(eq(verificationDocuments.id, documentId)).limit(1);
  if (!doc) return NextResponse.json({ error: "NOT_FOUND", message: "مدرک یافت نشد" }, { status: 404 });

  const newStatus = action === "approve" ? "approved" : "rejected";

  const [updated] = await db.update(verificationDocuments).set({
    status: newStatus as any,
    reviewedBy: auth.callerUser.user.id,
    reviewNote: reason || null,
    reviewedAt: new Date(),
    rejectionReason: action === "reject" ? reason : null,
  } as any).where(eq(verificationDocuments.id, documentId)).returning();

  // Log event
  await db.insert(verificationEvents).values({
    specialistId: doc.specialistId,
    actorId: auth.callerUser.user.id,
    actorRole: auth.callerUser.user.role,
    fromStatus: doc.status as any,
    toStatus: newStatus as any,
    reason: reason || (action === "approve" ? "تایید شد" : "رد شد"),
    metadata: { documentId, documentType: doc.documentType },
  } as any);

  // Update specialist verificationLevel if needed
  if (action === "approve") {
    // If all required docs approved, upgrade level
    const allDocs = await db.select().from(verificationDocuments).where(eq(verificationDocuments.specialistId, doc.specialistId));
    const approvedCount = allDocs.filter(d => d.status === "approved").length;
    let newLevel = "BASIC";
    if (approvedCount >= 3) newLevel = "VERIFIED";
    if (approvedCount >= 5) newLevel = "PROFESSIONALLY_VERIFIED";

    await db.update(specialistProfiles).set({
      verificationStatus: "approved" as any,
      verificationLevel: newLevel as any,
      verificationLevelUpdatedAt: new Date(),
      lastVerificationAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(specialistProfiles.id, doc.specialistId));
  }

  return NextResponse.json({ success: true, data: updated, message: action === "approve" ? "مدرک تایید شد" : "مدرک رد شد" });
}
