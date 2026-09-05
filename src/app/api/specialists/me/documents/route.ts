import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { verificationDocuments } from "@/db/schema";
import { requireCallerUser } from "../../../_lib/slice";
import { getSpecialistContext } from "../../../_lib/specialist";
import { logActivity } from "../../../_lib/activity";
import { resolveOwnedPrivateDocumentUrl } from "../../../_lib/files";
import { ALLOWED_DOCUMENT_TYPES } from "@/db/service-requirements";

// ─── SPECIALIST VERIFICATION DOCUMENTS ─────────────────────────────────────
// POST /api/specialists/me/documents
//   { documentType, fileUrl }  → adds a document pending staff review.
// Files themselves go through the global upload endpoint (/api/files/upload).

// One definition, shared with the verification form the specialist fills in and
// with the `document_type` CHECK constraint added in migration 0032 — the
// accepted types, their labels and their descriptions can no longer diverge.
const ALLOWED_TYPES: readonly string[] = ALLOWED_DOCUMENT_TYPES;

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }

  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  try {
    const body = await req.json();
    const documentType = String(body.documentType ?? "");
    const fileUrl = String(body.fileUrl ?? "").trim();

    if (!ALLOWED_TYPES.includes(documentType)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "نوع مدرک معتبر نیست" },
        { status: 400 }
      );
    }
    if (!fileUrl || fileUrl.length > 500) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "فایل مدرک معتبر نیست" },
        { status: 400 }
      );
    }

    const privateUrl = await resolveOwnedPrivateDocumentUrl(fileUrl, auth.callerUser.user.id);
    if (!privateUrl) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "مدرک باید از مسیر بارگذاری خصوصی کاریکسو باشد" },
        { status: 400 }
      );
    }

    const [inserted] = await db
      .insert(verificationDocuments)
      .values({
        specialistId: ctx.profile.id,
        documentType,
        fileUrl: privateUrl,
        status: "pending",
      })
      .returning();

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "verification_document_uploaded",
      entityType: "verification_document",
      entityId: inserted.id,
      metadata: { documentType },
    });

    return NextResponse.json({
      success: true,
      message: "مدرک بارگذاری شد و در انتظار بررسی است",
      data: {
        id: inserted.id,
        documentType: inserted.documentType,
        fileUrl: inserted.fileUrl,
        status: inserted.status,
        createdAt: inserted.createdAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات مدرک معتبر نیست" },
      { status: 400 }
    );
  }
}
