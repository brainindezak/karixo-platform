import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { verificationDocuments, specialistProfiles, users } from "@/db/schema";
import { requireStaffAccess } from "../../../../../../_lib/authorization";
import { logActivity } from "../../../../../../_lib/activity";
import { reconcileQualificationsOnIdentityApproval } from "@/core/trust/qualification-db";
import { isIdentityApproved } from "@/core/trust/qualification";

// ─── VERIFICATION DOCUMENT REVIEW (admin) ───────────────────────────────────
// POST /api/admin/specialists/[id]/documents/[docId]/review  { action, note }
//
// Staff approves/rejects an uploaded verification document. After the
// review, the specialist's verificationStatus is recomputed from the
// REQUIRED documents (national_card + selfie must both be approved).

const REQUIRED_DOCS = ["national_card", "selfie"];

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  const { id, docId } = await params;
  const staff = await requireStaffAccess(req, "admin.specialists.verify");
  if (!staff.ok) return staff.res;
  // NOTE: `docId` is the document TYPE (national_card, selfie, …), which maps
  // to the varchar `document_type` column — NOT a uuid primary key. An
  // isUuid() guard here is therefore incorrect: it rejects every real request
  // the admin UI makes. Unknown types are answered with a clean 404 by the
  // lookup below (no 22P02 risk, since the column is varchar).

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const note = body.note ? String(body.note).trim().slice(0, 500) : null;

    if (!["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عملیات باید approve یا reject باشد" },
        { status: 400 }
      );
    }

    // The route segment is the document TYPE (national_card, selfie, …) —
    // resolved against the specialist's documents.
    const [doc] = await db
      .select()
      .from(verificationDocuments)
      .where(
        and(
          eq(verificationDocuments.specialistId, id),
          eq(verificationDocuments.documentType, docId)
        )
      )
      .limit(1);
    if (!doc) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "مدرک یافت نشد" },
        { status: 404 }
      );
    }

    await db
      .update(verificationDocuments)
      .set({
        status: action === "approve" ? "approved" : "rejected",
        reviewedBy: staff.ctx.user.id,
        reviewNote: note,
        reviewedAt: new Date(),
      })
      .where(
        and(
          eq(verificationDocuments.specialistId, id),
          eq(verificationDocuments.documentType, docId)
        )
      );

    // Recompute the specialist's verification status from required docs.
    const docRows = await db
      .select({ documentType: verificationDocuments.documentType, status: verificationDocuments.status })
      .from(verificationDocuments)
      .where(eq(verificationDocuments.specialistId, id));
    const statusByType = new Map(docRows.map((d) => [d.documentType, d.status]));
    const requiredApproved = REQUIRED_DOCS.every((t) => statusByType.get(t) === "approved");
    const anyRejected = REQUIRED_DOCS.some((t) => statusByType.get(t) === "rejected");

    const nextStatus = requiredApproved ? "approved" : anyRejected ? "rejected" : "pending";

    await db
      .update(specialistProfiles)
      .set({ verificationStatus: nextStatus, updatedAt: new Date() })
      .where(eq(specialistProfiles.id, id));

    // When identity becomes approved, promote pending LOW-risk service claims
    // to `approved` via the shared engine (identity ≠ qualification, but LOW +
    // identity-approved auto-qualifies). Manual-review rows are never touched.
    if (isIdentityApproved(nextStatus)) {
      await reconcileQualificationsOnIdentityApproval(db, {
        specialistId: id,
        identityApproved: true,
      });
    }

    const [specialist] = await db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .where(eq(specialistProfiles.id, id))
      .limit(1);

    await logActivity({
      userId: staff.ctx.user.id,
      action: `verification_document_${action === "approve" ? "approved" : "rejected"}`,
      entityType: "verification_document",
      entityId: docId,
      metadata: { specialistId: id, documentType: doc.documentType, note },
    });

    return NextResponse.json({
      success: true,
      message:
        action === "approve"
          ? "مدرک تایید شد"
          : "مدرک رد شد",
      data: { specialistId: id, docId, status: action === "approve" ? "approved" : "rejected", verificationStatus: nextStatus },
    });
  } catch {
    return NextResponse.json(
      { error: "REVIEW_ERROR", message: "خطا در بررسی مدرک" },
      { status: 500 }
    );
  }
}
