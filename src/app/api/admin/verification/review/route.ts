import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { verificationDocuments } from "@/db/schema";
import { withStaffAccess } from "../../../_lib/authorization";
import { applyIdentityReviewOutcome } from "@/core/trust/identityReview";
import { isUuid } from "@/core/validation/identifiers";
import { parseExpiresAtInput } from "@/core/trust/documentValidity";

// ─── ADMIN VERIFICATION REVIEW (legacy) — RBAC PROTECTED + AUDIT LOGGED ───
// Thin UUID-only alias over the shared identity-review writer. Every decision
// is limited to one pending document row, matching the canonical route.

export async function POST(req: NextRequest) {
  return withStaffAccess(req, "admin.specialists.verify", async (staff) => {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const documentId = typeof body.documentId === "string" ? body.documentId : "";
    const action = typeof body.action === "string" ? body.action : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

    const parsedExpiry = parseExpiresAtInput(body.expiresAt);
    if (!parsedExpiry.ok) {
      return NextResponse.json({ error: "VALIDATION", message: parsedExpiry.message }, { status: 400 });
    }

    if (!documentId || (action !== "approve" && action !== "reject")) {
      return NextResponse.json({ error: "VALIDATION", message: "documentId و یک action معتبر الزامی است" }, { status: 400 });
    }
    if (!isUuid(documentId)) {
      return NextResponse.json({ error: "NOT_FOUND", message: "مدرک یافت نشد" }, { status: 404 });
    }
    if (action === "reject" && !reason) {
      return NextResponse.json({ error: "VALIDATION", message: "برای رد، دلیل الزامی است" }, { status: 400 });
    }

    const [doc] = await db.select().from(verificationDocuments)
      .where(and(eq(verificationDocuments.id, documentId), eq(verificationDocuments.status, "pending")))
      .limit(1);
    if (!doc) return NextResponse.json({ error: "NOT_FOUND", message: "مدرک pending یافت نشد" }, { status: 404 });

    const newStatus = action === "approve" ? "approved" : "rejected";
    const [updated] = await db.update(verificationDocuments).set({
      status: newStatus,
      reviewedBy: staff.ctx.user.id,
      reviewNote: reason || null,
      reviewedAt: new Date(),
      rejectionReason: action === "reject" ? reason : null,
      ...(parsedExpiry.value !== undefined ? { expiresAt: parsedExpiry.value } : {}),
    }).where(and(
      eq(verificationDocuments.id, doc.id),
      eq(verificationDocuments.status, "pending"),
    )).returning();
    if (!updated) {
      return NextResponse.json({ error: "REVIEW_CONFLICT", message: "این مدرک قبلاً بررسی شده است" }, { status: 409 });
    }

    // The shared writer records the identity-level audit event and recomputes
    // every derived identity consequence from the latest effective documents.
    const outcome = await applyIdentityReviewOutcome(
      db,
      doc.specialistId,
      { id: staff.ctx.user.id, role: staff.ctx.user.role },
      {
        documentId: doc.id,
        documentType: doc.documentType,
        fromDocumentStatus: doc.status,
        toDocumentStatus: newStatus,
        reason: reason || undefined,
      }
    );
    if (!outcome) {
      return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        ...updated,
        verificationStatus: outcome.verificationStatus,
        verificationLevel: outcome.verificationLevel,
        identityApproved: outcome.identityApproved,
        profileCompletionScore: outcome.profileCompletionScore,
        qualificationsReconciled: outcome.qualificationsReconciled,
      },
      message: action === "approve" ? "مدرک تایید شد" : "مدرک رد شد",
    }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
  });
}
