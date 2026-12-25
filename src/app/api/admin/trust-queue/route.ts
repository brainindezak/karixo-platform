import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  specialistPersonnelPhotos,
  specialistPortfolio,
  specialistProfiles,
  users,
  verificationDocuments,
} from "@/db/schema";
import { withStaffAccess } from "@/app/api/_lib/authorization";
import { accessUrlForFile, storedFileIdFromAccessPath } from "@/app/api/_lib/files";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

/**
 * Mission 9 human-review queue: ONLY uploaded evidence awaiting a person —
 * personnel/profile photos, portfolio items, verification documents.
 * Automatic api.ir identity inquiries never enter this queue; they apply
 * themselves on trusted success and are only monitorable elsewhere.
 */
export async function GET(req: NextRequest) {
  return withStaffAccess(req, "admin.specialists.verify", async () => {
    const [photos, portfolio, documents] = await Promise.all([
      db.select({
        id: specialistPersonnelPhotos.id,
        specialistId: specialistPersonnelPhotos.specialistId,
        fileId: specialistPersonnelPhotos.fileId,
        photoKind: specialistPersonnelPhotos.photoKind,
        submittedAt: specialistPersonnelPhotos.submittedAt,
        specialistName: users.firstName,
        specialistLastName: users.lastName,
      }).from(specialistPersonnelPhotos)
        .innerJoin(specialistProfiles, eq(specialistPersonnelPhotos.specialistId, specialistProfiles.id))
        .innerJoin(users, eq(specialistProfiles.userId, users.id))
        .where(eq(specialistPersonnelPhotos.status, "pending"))
        .orderBy(desc(specialistPersonnelPhotos.submittedAt))
        .limit(100),
      db.select({
        id: specialistPortfolio.id,
        specialistId: specialistPortfolio.specialistId,
        title: specialistPortfolio.title,
        description: specialistPortfolio.description,
        imageUrl: specialistPortfolio.imageUrl,
        createdAt: specialistPortfolio.createdAt,
        specialistName: users.firstName,
        specialistLastName: users.lastName,
      }).from(specialistPortfolio)
        .innerJoin(specialistProfiles, eq(specialistPortfolio.specialistId, specialistProfiles.id))
        .innerJoin(users, eq(specialistProfiles.userId, users.id))
        .where(eq(specialistPortfolio.reviewStatus, "pending"))
        .orderBy(desc(specialistPortfolio.createdAt))
        .limit(100),
      db.select({
        id: verificationDocuments.id,
        specialistId: verificationDocuments.specialistId,
        documentType: verificationDocuments.documentType,
        fileUrl: verificationDocuments.fileUrl,
        submittedAt: verificationDocuments.submittedAt,
        specialistName: users.firstName,
        specialistLastName: users.lastName,
      }).from(verificationDocuments)
        .innerJoin(specialistProfiles, eq(verificationDocuments.specialistId, specialistProfiles.id))
        .innerJoin(users, eq(specialistProfiles.userId, users.id))
        .where(eq(verificationDocuments.status, "pending"))
        .orderBy(desc(verificationDocuments.submittedAt))
        .limit(100),
    ]);

    const nameOf = (n: string | null, l: string | null) => `${n ?? ""} ${l ?? ""}`.trim() || "متخصص";
    return NextResponse.json({
      success: true,
      data: {
        photos: photos.map((p) => ({
          id: p.id,
          kind: p.photoKind === "profile" ? "profile_photo" : "personal_photo",
          specialistId: p.specialistId,
          specialistName: nameOf(p.specialistName, p.specialistLastName),
          fileUrl: accessUrlForFile(p.fileId),
          submittedAt: p.submittedAt.toISOString(),
        })),
        portfolio: portfolio.map((p) => ({
          id: p.id,
          kind: "portfolio" as const,
          specialistId: p.specialistId,
          specialistName: nameOf(p.specialistName, p.specialistLastName),
          title: p.title,
          description: p.description,
          // imageUrl may be a stored-file access path or an external URL.
          fileUrl: p.imageUrl,
          submittedAt: p.createdAt.toISOString(),
        })),
        documents: documents.map((d) => ({
          id: d.id,
          kind: "document" as const,
          specialistId: d.specialistId,
          specialistName: nameOf(d.specialistName, d.specialistLastName),
          documentType: d.documentType,
          fileUrl: d.fileUrl,
          submittedAt: d.submittedAt.toISOString(),
        })),
      },
    }, { headers: PRIVATE_HEADERS });
  });
}
