import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { verificationDocuments, verificationEvents, specialistProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireCallerUser } from "../../../_lib/slice";
import { reconcileQualificationsOnIdentityApproval } from "@/core/trust/qualification-db";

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

  // ── Recompute IDENTITY from the REQUIRED documents ────────────────────
  // Identity approval is gated on national_card + selfie both being approved
  // — the SAME rule as the canonical /documents/[docId]/review endpoint. A
  // single approved certificate/license must never flip identity to approved
  // on its own. verificationLevel (BASIC/VERIFIED/PROFESSIONALLY_VERIFIED) is
  // an additional signal derived from how many docs are approved.
  const REQUIRED_DOCS = ["national_card", "selfie"];
  const allDocs = await db
    .select({ documentType: verificationDocuments.documentType, status: verificationDocuments.status })
    .from(verificationDocuments)
    .where(eq(verificationDocuments.specialistId, doc.specialistId));
  const statusByType = new Map(allDocs.map((d) => [d.documentType, d.status]));
  const requiredApproved = REQUIRED_DOCS.every((t) => statusByType.get(t) === "approved");
  const anyRequiredRejected = REQUIRED_DOCS.some((t) => statusByType.get(t) === "rejected");
  const identityStatus = requiredApproved ? "approved" : anyRequiredRejected ? "rejected" : "pending";

  const approvedCount = allDocs.filter((d) => d.status === "approved").length;
  let newLevel = "BASIC";
  if (requiredApproved) newLevel = "VERIFIED";
  if (requiredApproved && approvedCount >= 3) newLevel = "PROFESSIONALLY_VERIFIED";

  await db.update(specialistProfiles).set({
    verificationStatus: identityStatus as any,
    verificationLevel: newLevel as any,
    verificationLevelUpdatedAt: new Date(),
    lastVerificationAt: requiredApproved ? new Date() : null,
    updatedAt: new Date(),
  }).where(eq(specialistProfiles.id, doc.specialistId));

  // Promote pending LOW-risk service claims once identity is approved (shared
  // engine; manual-review rows are never touched).
  if (identityStatus === "approved") {
    await reconcileQualificationsOnIdentityApproval(db, {
      specialistId: doc.specialistId,
      identityApproved: true,
    });
  }

  return NextResponse.json({ success: true, data: updated, message: action === "approve" ? "مدرک تایید شد" : "مدرک رد شد" });
}
