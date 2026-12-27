import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { verificationDocuments } from "@/db/schema";
import { withStaffAccess } from "../../../../../../_lib/authorization";
import { logActivity } from "../../../../../../_lib/activity";
import { applyIdentityReviewOutcomeInTransaction } from "@/core/trust/identityReview";
import { parseExpiresAtInput } from "@/core/trust/documentValidity";
import { isUuid } from "@/core/validation/identifiers";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { recomputeProfessionalTrustForOwner, notifyTrustApproval, notifyTrustRejection, specialistOwnerUserId } from "@/core/trust/professionalTrust";

/**
 * Carries a ready HTTP error out of the review transaction. Throwing rolls the
 * document update back instead of committing a decision that could not be
 * paired with its identity consequence.
 */
class ReviewRollbackResponse extends Error {
  constructor(readonly response: NextResponse) {
    super("IDENTITY_REVIEW_ROLLBACK");
  }
}

// ─── VERIFICATION DOCUMENT REVIEW (admin) ───────────────────────────────────
// POST /api/admin/specialists/[id]/documents/[docId]/review  { action, note }
//
// Staff approves/rejects an uploaded verification document. This route owns
// ONLY the document row; every consequence for the specialist's identity
// (verification_status, verification_level, the verification_events audit row,
// the persisted completion score and the LOW-risk qualification promotion) is
// applied by the shared `applyIdentityReviewOutcome()` — the same function the
// legacy `/api/admin/verification/review` endpoint calls, so the two can no
// longer persist different state.

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  return withStaffAccess(req, "admin.specialists.verify", async (staff) => {
  const { id, docId } = await params;
  // Current clients address one uploaded row by UUID. A legacy type segment is
  // accepted only when exactly one pending row matches; duplicates are
  // ambiguous and must be reviewed by UUID so no file's decision is skipped or
  // accidentally applied without its own identity outcome and audit.
  const byId = isUuid(docId);
  let operation = "request.parse";

  try {
    const rawBody: unknown = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "بدنه درخواست معتبر نیست" },
        { status: 400 }
      );
    }
    const body = rawBody as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;

    if (!["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عملیات باید approve یا reject باشد" },
        { status: 400 }
      );
    }
    if (action === "reject" && !note) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "برای رد مدرک، ذکر دلیل الزامی است" },
        { status: 400 }
      );
    }

    // Optional expiry the reviewer stamps on an approval (renewable licences,
    // certificates). undefined = unchanged, null = clear, future date = set.
    // History is never rewritten — expiry governs usability only.
    const parsedExpiry = parseExpiresAtInput(body.expiresAt);
    if (!parsedExpiry.ok) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: parsedExpiry.message },
        { status: 400 }
      );
    }

    const documentScope = byId
      ? and(
          eq(verificationDocuments.specialistId, id),
          eq(verificationDocuments.id, docId),
          eq(verificationDocuments.status, "pending"),
        )
      : and(
          eq(verificationDocuments.specialistId, id),
          eq(verificationDocuments.documentType, docId),
          eq(verificationDocuments.status, "pending"),
        );
    operation = "review.load_pending_document";
    const result = await db.transaction(async (tx) => {
    const matchingDocs = await tx
      .select()
      .from(verificationDocuments)
      .where(documentScope)
      .orderBy(desc(verificationDocuments.submittedAt), desc(verificationDocuments.createdAt))
      .limit(byId ? 1 : 2);
    if (!matchingDocs.length) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "مدرک یافت نشد" },
        { status: 404 }
      );
    }
    if (!byId && matchingDocs.length > 1) {
      return NextResponse.json(
        { error: "AMBIGUOUS_DOCUMENT_TYPE", message: "چند مدرک در انتظار بررسی است؛ از شناسهٔ اختصاصی هر فایل استفاده کنید" },
        { status: 409 }
      );
    }
    const doc = matchingDocs[0];

    operation = "review.update_document";
    const updatedDocs = await tx
      .update(verificationDocuments)
      .set({
        status: action === "approve" ? "approved" : "rejected",
        reviewedBy: staff.ctx.user.id,
        reviewNote: note,
        reviewedAt: new Date(),
        rejectionReason: action === "reject" ? note : null,
        ...(parsedExpiry.value !== undefined ? { expiresAt: parsedExpiry.value } : {}),
      })
      .where(and(
        eq(verificationDocuments.specialistId, id),
        eq(verificationDocuments.id, doc.id),
        eq(verificationDocuments.status, "pending"),
      ))
      .returning({ id: verificationDocuments.id });
    if (!updatedDocs.length) {
      return NextResponse.json({ error: "REVIEW_CONFLICT", message: "این مدرک قبلاً بررسی شده است" }, { status: 409 });
    }

    // Recompute identity state + level + audit trail + completion score and
    // promote LOW-risk claims — ONE shared writer, never a per-route copy.
    // Previously this route skipped `verification_events` entirely and never
    // wrote `verification_level`, so a specialist approved here stayed BASIC
    // forever and had their trust score (weight 15/100) permanently suppressed.
    operation = "review.apply_identity_outcome";
    const outcome = await applyIdentityReviewOutcomeInTransaction(tx, id, {
      id: staff.ctx.user.id,
      role: staff.ctx.user.role,
    }, {
      documentId: doc.id,
      documentType: doc.documentType,
      fromDocumentStatus: doc.status,
      toDocumentStatus: action === "approve" ? "approved" : "rejected",
      reason: note ?? undefined,
    });
    if (!outcome) {
      throw new ReviewRollbackResponse(NextResponse.json(
        { error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" },
        { status: 404 }
      ));
    }
    return { doc, updatedDocs, outcome };
    });
    if (result instanceof NextResponse) return result;
    const { doc, updatedDocs, outcome } = result;
    const nextStatus = outcome.verificationStatus;

    operation = "review.activity_log";
    await logActivity({
      userId: staff.ctx.user.id,
      action: `verification_document_${action === "approve" ? "approved" : "rejected"}`,
      entityType: "verification_document",
      entityId: doc.id,
      metadata: { specialistId: id, documentId: doc.id, affectedDocumentIds: updatedDocs.map((row) => row.id), documentType: doc.documentType, note },
    });

    // Professional trust side-effects: approval may earn points/tags, a
    // rejection sends a correction notice; the suggestion sync resolves
    // itself from the new evidence state. Both decisions notify the
    // specialist (dedupe per document).
    {
      const ownerId = await specialistOwnerUserId(id).catch(() => null);
      if (ownerId && action === "reject" && note) {
        await notifyTrustRejection({
          userId: ownerId,
          kind: "document",
          entityId: doc.id,
          titleFa: "یک مدرک نیاز به اصلاح دارد",
          bodyFa: `دلیل بررسی: ${note} — مدرک اصلاح‌شده بفرستید؛ فعالیت شما همچنان آزاد است.`,
          link: "/specialist/trust#documents",
        });
      } else if (ownerId && action === "approve") {
        await notifyTrustApproval({
          userId: ownerId,
          kind: "document",
          entityId: doc.id,
          titleFa: "مدرک شما تایید شد",
          bodyFa: "مدرک ارسالی شما توسط تیم بررسی تایید شد و در پرونده تخصصی شما ثبت گردید.",
          link: "/specialist/trust#documents",
        });
      }
    }
    await recomputeProfessionalTrustForOwner(id);

    return NextResponse.json({
      success: true,
      message:
        action === "approve"
          ? "مدرک تایید شد"
          : "مدرک رد شد",
      data: {
        specialistId: id,
        docId,
        status: action === "approve" ? "approved" : "rejected",
        expiresAt: parsedExpiry.value === undefined ? doc.expiresAt : parsedExpiry.value,
        verificationStatus: nextStatus,
        verificationLevel: outcome.verificationLevel,
        identityApproved: outcome.identityApproved,
        profileCompletionScore: outcome.profileCompletionScore,
        qualificationsReconciled: outcome.qualificationsReconciled,
      },
    });
  } catch (error) {
    if (error instanceof ReviewRollbackResponse) return error.response;
    console.error("Specialist document review failed", { operation, code: safeServiceErrorCode(error) });
    return NextResponse.json(
      { error: "REVIEW_ERROR", message: "خطا در بررسی مدرک" },
      { status: 500 }
    );
  }
  });
}
