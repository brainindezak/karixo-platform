import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { verificationDocuments, verificationEvents, specialistProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireCallerUser, getSpecialistProfileForUser } from "../../_lib/slice";

// ─── VERIFICATION SUBMISSION — SERVER-SIDE, EVENT LOGGED ──────────────────

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }

  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل یافت نشد" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const { documentType, fileUrl, expiresAt } = body;

  const allowedTypes = ["identity", "phone", "email", "professional", "license", "certificate", "portfolio", "business", "national_card", "selfie"];
  if (!allowedTypes.includes(documentType)) {
    return NextResponse.json({ error: "VALIDATION", message: "نوع مدرک نامعتبر است" }, { status: 400 });
  }
  const isSafeRef =
    typeof fileUrl === "string" &&
    (fileUrl.startsWith("/api/files/private?key=") ||
      fileUrl.startsWith("/mock-storage/") ||
      fileUrl.startsWith("https://"));
  if (!fileUrl || typeof fileUrl !== "string" || fileUrl.length > 500 || !isSafeRef) {
    return NextResponse.json({ error: "VALIDATION", message: "فایل مدرک معتبر نیست" }, { status: 400 });
  }

  // Reject a duplicate PENDING document of the same type (re-submission is
  // allowed once the previous one was reviewed).
  const pendingSameType = await db
    .select({ id: verificationDocuments.id, documentType: verificationDocuments.documentType, status: verificationDocuments.status })
    .from(verificationDocuments)
    .where(eq(verificationDocuments.specialistId, profile.id))
    .then((rows) => rows.filter((r) => r.documentType === documentType && r.status === "pending"));
  if (pendingSameType.length > 0) {
    return NextResponse.json(
      { error: "DUPLICATE_PENDING", message: "مدرکی از این نوع در انتظار بررسی است" },
      { status: 409 }
    );
  }

  // Insert document
  const [doc] = await db.insert(verificationDocuments).values({
    specialistId: profile.id,
    documentType,
    fileUrl: fileUrl.slice(0, 500), // store URL, not file content — secure storage abstraction
    status: "pending" as any,
    submittedAt: new Date(),
    expiresAt: expiresAt ? new Date(expiresAt) : null,
    metadata: {},
  } as any).returning();

  // Log verification event
  await db.insert(verificationEvents).values({
    specialistId: profile.id,
    actorId: auth.callerUser.user.id,
    actorRole: auth.callerUser.user.role,
    fromStatus: profile.verificationStatus as any,
    toStatus: "pending" as any,
    reason: `مدرک ${documentType} ارسال شد`,
    metadata: { documentType, documentId: doc.id },
  } as any);

  // Update specialist verification status to pending if was not_started
  if (profile.verificationStatus === "not_started" || !profile.verificationStatus) {
    await db.update(specialistProfiles).set({
      verificationStatus: "pending" as any,
      updatedAt: new Date(),
    }).where(eq(specialistProfiles.id, profile.id));
  }

  return NextResponse.json({ success: true, data: doc, message: "مدرک با موفقیت ارسال شد و در صف بررسی قرار گرفت" }, { status: 201 });
}
