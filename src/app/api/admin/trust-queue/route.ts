import { desc, eq, inArray } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  specialistPersonnelPhotos,
  specialistPortfolio,
  specialistProfiles,
  specialistServices,
  services,
  users,
  verificationDocuments,
} from "@/db/schema";
import { resolveRiskProfiles } from "@/db/catalog";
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

    // Which pending license uploads satisfy a MANDATORY service license?
    // Derived server-side from the specialist's claimed services through the
    // same risk resolver every gate uses — never from client input. Only
    // specialists with a pending license document are resolved (batch).
    const licenseSpecialistIds = [...new Set(
      documents.filter((d) => d.documentType === "license").map((d) => d.specialistId),
    )];
    const licenseServicesBySpecialist = new Map<string, string[]>();
    if (licenseSpecialistIds.length > 0) {
      const claimed = await db
        .select({
          specialistId: specialistServices.specialistId,
          serviceId: services.id,
          serviceSlug: services.slug,
          serviceName: services.name,
        })
        .from(specialistServices)
        .innerJoin(services, eq(specialistServices.serviceId, services.id))
        .where(inArray(specialistServices.specialistId, licenseSpecialistIds));
      const riskMap = await resolveRiskProfiles(
        db,
        claimed.map((c) => ({ id: c.serviceId, slug: c.serviceSlug, name: c.serviceName })),
      );
      for (const c of claimed) {
        if (riskMap.get(c.serviceId)?.profile?.requiresLicense) {
          const names = licenseServicesBySpecialist.get(c.specialistId) ?? [];
          names.push(c.serviceName);
          licenseServicesBySpecialist.set(c.specialistId, names);
        }
      }
    }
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
          // Licence uploads that discharge a mandatory per-service license
          // requirement are flagged (with the service names) so the reviewer
          // sees the «الزامی» stakes before deciding.
          isLicenseRequired: d.documentType === "license" &&
            (licenseServicesBySpecialist.get(d.specialistId)?.length ?? 0) > 0,
          licenseServices: licenseServicesBySpecialist.get(d.specialistId) ?? [],
        })),
      },
    }, { headers: PRIVATE_HEADERS });
  });
}
