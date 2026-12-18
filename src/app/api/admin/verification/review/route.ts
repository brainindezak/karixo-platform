import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { verificationDocuments } from "@/db/schema";
import { withStaffAccess } from "../../../_lib/authorization";
import { applyIdentityReviewOutcomeInTransaction } from "@/core/trust/identityReview";
import { isUuid } from "@/core/validation/identifiers";
import { parseExpiresAtInput } from "@/core/trust/documentValidity";

/**
 * Carries a ready HTTP error out of the review transaction so the document
 * update rolls back when no identity outcome can be applied.
 */
class ReviewRollbackResponse extends Error {
  constructor(readonly response: NextResponse) {
    super("IDENTITY_REVIEW_ROLLBACK");
  }
}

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

    try {
      const result = await db.transaction(async (tx) => {
        const [doc] = await tx.select().from(verificationDocuments)
          .where(and(eq(verificationDocuments.id, documentId), eq(verificationDocuments.status, "pending")))
          .limit(1);
        if (!doc) return NextResponse.json({ error: "NOT_FOUND", message: "مدرک pending یافت نشد" }, { status: 404 });

        const newStatus = action === "approve" ? "approved" : "rejected";
        const [updated] = await tx.update(verificationDocuments).set({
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

        // The shared writer records the identity-level audit event, recomputes
        // every derived identity consequence and updates the completion score
        // in THIS transaction, so the document decision and its consequences
        // commit or roll back together.
        const outcome = await applyIdentityReviewOutcomeInTransaction(
          tx,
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
          throw new ReviewRollbackResponse(
            NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 })
          );
        }
        return { updated, outcome };
      });
      if (result instanceof NextResponse) return result;
      const { updated, outcome } = result;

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
    } catch (error) {
      if (error instanceof ReviewRollbackResponse) return error.response;
      return NextResponse.json(
        { error: "REVIEW_ERROR", message: "خطا در بررسی مدرک" },
        { status: 500 }
      );
    }
  });
}
