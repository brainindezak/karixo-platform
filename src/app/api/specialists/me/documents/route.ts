import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { verificationDocuments } from "@/db/schema";
import { requireCallerUser } from "../../../_lib/slice";
import { getSpecialistContext } from "../../../_lib/specialist";
import { logActivity } from "../../../_lib/activity";

// ─── SPECIALIST VERIFICATION DOCUMENTS ─────────────────────────────────────
// POST /api/specialists/me/documents
//   { documentType, fileUrl }  → adds a document pending staff review.
// Files themselves go through the global upload endpoint (/api/files/upload).

const ALLOWED_TYPES = [
  "national_card",
  "selfie",
  "license",
  "certificate",
];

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
    // Only references produced by our own upload pipeline are acceptable:
    // the private-file broker (KYC bucket), mock storage (dev), or an https
    // URL. Anything else (javascript:, data:, file:, …) is rejected.
    const isSafeRef =
      fileUrl.startsWith("/api/files/private?key=") ||
      fileUrl.startsWith("/mock-storage/") ||
      fileUrl.startsWith("https://");
    if (!fileUrl || fileUrl.length > 500 || !isSafeRef) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "فایل مدرک معتبر نیست" },
        { status: 400 }
      );
    }

    const [inserted] = await db
      .insert(verificationDocuments)
      .values({
        specialistId: ctx.profile.id,
        documentType,
        fileUrl,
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
