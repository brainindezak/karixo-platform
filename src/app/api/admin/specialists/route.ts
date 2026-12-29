import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { users, specialistProfiles, verificationDocuments, storedFiles, specialistServiceQualifications, specialistServices, services, specialistPersonnelPhotos, specialistPortfolio } from "@/db/schema";
import { requireStaffAccess } from "../../_lib/authorization";
import { accessUrlForFile, storedFileIdFromAccessPath } from "../../_lib/files";
import { effectiveDocumentStatus } from "@/core/trust/documentValidity";
import { resolveRiskProfiles } from "@/db/catalog";
import { isAllowedUploadMime } from "@/services/storage/file-limits";
import { runWithRlsUserIdentity } from "@/db/rls-identity";

// ─── KARIXO ADMIN SPECIALIST MANAGEMENT (final completion) ──────────────────
// GET /api/admin/specialists?status=…&search=…
// Real specialist registry from PostgreSQL (staff-only). Includes per-
// specialist verification document counts for the review workflow.

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.specialists.view");
  if (!staff.ok) return staff.res;

  const canReviewDocuments = staff.ctx.permissions.includes("*") || staff.ctx.permissions.includes("admin.specialists.verify");
  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "";
  const search = url.searchParams.get("search")?.trim() || "";

  const conditions: SQL[] = [];
  if (status && status !== "all") conditions.push(eq(specialistProfiles.verificationStatus, status as never));
  if (search) {
    conditions.push(
      sql`(${users.firstName} ilike ${`%${search}%`} or ${users.lastName} ilike ${`%${search}%`} or ${users.phone} ilike ${`%${search}%`})`
    );
  }

  // RLS-protected profiles, documents, and files must be queried within the
  // verified staff identity, not merely after validating the session cookie.
  return runWithRlsUserIdentity({ kind: "user", subject: staff.ctx.user.id }, async () => {
    const rows = await db
      .select({
        profile: {
          id: specialistProfiles.id,
          bio: specialistProfiles.bio,
          rating: specialistProfiles.rating,
          completedJobs: specialistProfiles.completedJobs,
          verificationStatus: specialistProfiles.verificationStatus,
          isAvailable: specialistProfiles.isAvailable,
          skills: specialistProfiles.skills,
          createdAt: specialistProfiles.createdAt,
        },
        firstName: users.firstName,
        lastName: users.lastName,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
      })
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(specialistProfiles.createdAt))
      .limit(200);

    const profileIds = rows.map((r) => r.profile.id);
    const docRows = profileIds.length
      ? await db
          .select({
            id: verificationDocuments.id,
            specialistId: verificationDocuments.specialistId,
            specialistUserId: specialistProfiles.userId,
            documentType: verificationDocuments.documentType,
            fileUrl: verificationDocuments.fileUrl,
            fileOwnerUserId: storedFiles.ownerUserId,
            fileBucket: storedFiles.bucket,
            fileFolder: storedFiles.folder,
            fileVisibility: storedFiles.visibility,
            contentType: storedFiles.contentType,
            status: verificationDocuments.status,
            expiresAt: verificationDocuments.expiresAt,
          })
          .from(verificationDocuments)
          .innerJoin(specialistProfiles, eq(verificationDocuments.specialistId, specialistProfiles.id))
          .leftJoin(storedFiles, sql`${verificationDocuments.fileUrl}=('/api/files/' || ${storedFiles.id}::text)`)
          .where(inArray(verificationDocuments.specialistId, profileIds))
      : [];
    const photoRows = profileIds.length && canReviewDocuments
      ? await db.selectDistinctOn([specialistPersonnelPhotos.specialistId], {
          id: specialistPersonnelPhotos.id,
          specialistId: specialistPersonnelPhotos.specialistId,
          fileId: specialistPersonnelPhotos.fileId,
          photoKind: specialistPersonnelPhotos.photoKind,
          status: specialistPersonnelPhotos.status,
          rejectionReason: specialistPersonnelPhotos.rejectionReason,
          submittedAt: specialistPersonnelPhotos.submittedAt,
          reviewedAt: specialistPersonnelPhotos.reviewedAt,
          specialistUserId: specialistProfiles.userId,
          userRole: users.role,
          userActive: users.isActive,
          userDeletedAt: users.deletedAt,
          userSuspendedAt: users.suspendedAt,
          fileOwnerUserId: storedFiles.ownerUserId,
          fileBucket: storedFiles.bucket,
          fileFolder: storedFiles.folder,
          fileVisibility: storedFiles.visibility,
          contentType: storedFiles.contentType,
          byteSize: storedFiles.byteSize,
        })
          .from(specialistPersonnelPhotos)
          .innerJoin(specialistProfiles, eq(specialistPersonnelPhotos.specialistId, specialistProfiles.id))
          .innerJoin(users, eq(specialistProfiles.userId, users.id))
          .innerJoin(storedFiles, eq(specialistPersonnelPhotos.fileId, storedFiles.id))
          .where(inArray(specialistPersonnelPhotos.specialistId, profileIds))
          .orderBy(specialistPersonnelPhotos.specialistId, desc(specialistPersonnelPhotos.submittedAt),
            desc(specialistPersonnelPhotos.createdAt), desc(specialistPersonnelPhotos.id))
      : [];
    const photoByProfile = new Map(photoRows.map((photo) => [photo.specialistId, photo]));
    // Pilot-linked evidence is read through the pilot's audited, case-scoped
    // signed-URL endpoint, never the classic /api/files staff boundary. The
    // optional catalog is staging-only; if it exists but cannot be inspected,
    // fail closed by withholding every classic file handle in this response.
    let pilotLinkedFileUrls: Set<string> | null = new Set();
    if (docRows.length) {
      try {
        const catalog = await db.execute(sql`SELECT to_regclass('public.professional_credentials') IS NOT NULL AS present`);
        if (catalog.rows[0]?.present === true) {
          const linked = await db.execute(sql`SELECT d.file_url AS "fileUrl"
            FROM public.professional_credentials pc
            JOIN public.verification_documents d ON d.id=pc.document_id
            WHERE d.file_url IN (${sql.join(docRows.map((doc) => sql`${doc.fileUrl}`), sql`, `)})`);
          pilotLinkedFileUrls = new Set(linked.rows.map((row) => String((row as { fileUrl: string }).fileUrl)));
        }
      } catch {
        pilotLinkedFileUrls = null;
      }
    }
    const docsByProfile = new Map<string, typeof docRows>();
    for (const d of docRows) {
      const list = docsByProfile.get(d.specialistId) ?? [];
      list.push(d);
      docsByProfile.set(d.specialistId, list);
    }

    // Per-service qualification status counts (service-level, not identity).
    const qualRows = profileIds.length
      ? await db
          .select({
            specialistId: specialistServiceQualifications.specialistId,
            status: specialistServiceQualifications.status,
          })
          .from(specialistServiceQualifications)
          .where(inArray(specialistServiceQualifications.specialistId, profileIds))
      : [];
    const qualsByProfile = new Map<string, { status: string; count: number }[]>();
    for (const q of qualRows) {
      const list = qualsByProfile.get(q.specialistId) ?? [];
      list.push({ status: q.status, count: 1 });
      qualsByProfile.set(q.specialistId, list);
    }
    const qualCount = (profileId: string, status: string) =>
      (qualsByProfile.get(profileId) ?? []).filter((x) => x.status === status).length;

    // Portfolio evidence (sample-work images) awaiting human review — shown
    // in its own category next to documents and photos, never conflated
    // with the automatic identity result.
    const portfolioRows = profileIds.length
      ? await db
          .select({
            id: specialistPortfolio.id,
            specialistId: specialistPortfolio.specialistId,
            title: specialistPortfolio.title,
            description: specialistPortfolio.description,
            imageUrl: specialistPortfolio.imageUrl,
            reviewStatus: specialistPortfolio.reviewStatus,
            rejectionReason: specialistPortfolio.rejectionReason,
            createdAt: specialistPortfolio.createdAt,
          })
          .from(specialistPortfolio)
          .where(inArray(specialistPortfolio.specialistId, profileIds))
          .orderBy(desc(specialistPortfolio.createdAt))
      : [];
    const portfolioByProfile = new Map<string, typeof portfolioRows>();
    for (const item of portfolioRows) {
      const list = portfolioByProfile.get(item.specialistId) ?? [];
      list.push(item);
      portfolioByProfile.set(item.specialistId, list);
    }

    // Claimed services that carry a MANDATORY legal-license requirement
    // (server-derived via the shared risk resolver). The review dialog uses
    // these names to mark a license upload as «مجوز الزامی خدمت» instead of
    // an ordinary optional document.
    const licenseRequiredByProfile = new Map<string, string[]>();
    if (profileIds.length) {
      const claimedRows = await db
        .select({
          specialistId: specialistServices.specialistId,
          serviceId: services.id,
          serviceSlug: services.slug,
          serviceName: services.name,
        })
        .from(specialistServices)
        .innerJoin(services, eq(specialistServices.serviceId, services.id))
        .where(inArray(specialistServices.specialistId, profileIds));
      if (claimedRows.length) {
        const riskMap = await resolveRiskProfiles(
          db,
          claimedRows.map((c) => ({ id: c.serviceId, slug: c.serviceSlug, name: c.serviceName })),
        );
        for (const c of claimedRows) {
          if (riskMap.get(c.serviceId)?.profile?.requiresLicense) {
            const names = licenseRequiredByProfile.get(c.specialistId) ?? [];
            names.push(c.serviceName);
            licenseRequiredByProfile.set(c.specialistId, names);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: rows.map((r) => {
        const docs = docsByProfile.get(r.profile.id) ?? [];
        return {
          id: r.profile.id,
          name: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص",
          phone: r.phone,
          avatarUrl: r.avatarUrl,
          bio: r.profile.bio,
          rating: Number(r.profile.rating),
          jobs: r.profile.completedJobs,
          verificationStatus: r.profile.verificationStatus,
          isAvailable: r.profile.isAvailable,
          skills: r.profile.skills,
          // Effective status is what the gates use: approved-but-expired reads
          // as "expired" here too, so the badge never claims a usable document
          // the verification engine would refuse.
          documents: docs.map((d) => {
            const fileId = canReviewDocuments ? storedFileIdFromAccessPath(d.fileUrl) : null;
            const pilotCredentialLinked = pilotLinkedFileUrls === null || pilotLinkedFileUrls.has(d.fileUrl);
            const privateOwnedVerificationFile = Boolean(
              !pilotCredentialLinked && fileId && d.specialistUserId && d.fileOwnerUserId === d.specialistUserId &&
              d.fileBucket === "documents" && d.fileFolder?.toLowerCase() === "verification" &&
              d.fileVisibility === "private" && isAllowedUploadMime(d.contentType ?? "")
            );
            return {
              id: d.id,
              documentType: d.documentType,
              status: effectiveDocumentStatus(d),
              expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
              // Only entitled reviewers receive a same-origin private file
              // handle, and only when it resolves to the owner's private
              // verification upload. /api/files re-checks access at download.
              fileUrl: privateOwnedVerificationFile ? `/api/files/${fileId}` : null,
            };
          }),
          personnelPhoto: (() => {
            const photo = photoByProfile.get(r.profile.id);
            if (!photo) return null;
            // Personal photos live in documents/personnel-photo and stay
            // private forever; profile photos stage privately in the
            // avatars bucket and flip public only on approval. Both kinds
            // must reach the reviewer at /api/files (which re-checks access
            // and the personnel-photo link) — gating on the documents
            // bucket alone silently hid every profile photo from review.
            const imageInBounds = ["image/jpeg", "image/png", "image/webp"].includes(photo.contentType) &&
              photo.byteSize >= 1 && photo.byteSize <= 5 * 1024 * 1024;
            const personalPhotoFile = photo.fileBucket === "documents" &&
              photo.fileFolder?.toLowerCase() === "personnel-photo" &&
              photo.fileVisibility === "private" && imageInBounds;
            const profilePhotoFile = photo.photoKind === "profile" && photo.fileBucket === "avatars" &&
              ["avatar", "avatars", "profile"].includes(photo.fileFolder?.toLowerCase() ?? "") &&
              (photo.fileVisibility === "private" || (photo.fileVisibility === "public" && photo.status === "approved")) &&
              imageInBounds;
            const privatePersonnelPhoto = Boolean(
              canReviewDocuments && photo.fileOwnerUserId === photo.specialistUserId &&
              photo.userRole === "specialist" && photo.userActive && !photo.userDeletedAt && !photo.userSuspendedAt &&
              (personalPhotoFile || profilePhotoFile)
            );
            return {
              id: photo.id,
              // profile photos publish on approval; personal photos never do.
              photoKind: photo.photoKind,
              status: photo.status,
              rejectionReason: photo.rejectionReason,
              submittedAt: photo.submittedAt.toISOString(),
              reviewedAt: photo.reviewedAt?.toISOString() ?? null,
              fileUrl: privatePersonnelPhoto ? accessUrlForFile(photo.fileId) : null,
            };
          })(),
          portfolio: (portfolioByProfile.get(r.profile.id) ?? []).map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            imageUrl: item.imageUrl,
            reviewStatus: item.reviewStatus,
            rejectionReason: item.rejectionReason,
            createdAt: item.createdAt.toISOString(),
          })),
          // Names of claimed services whose activity legally requires a
          // license — a «license» document from this specialist is then the
          // mandatory صلاحیت‌نامه, reviewed with priority context.
          licenseRequiredServices: licenseRequiredByProfile.get(r.profile.id) ?? [],
          qualifications: {
            approved: qualCount(r.profile.id, "approved"),
            pending: qualCount(r.profile.id, "pending"),
            reviewRequired: qualCount(r.profile.id, "review_required"),
            rejected: qualCount(r.profile.id, "rejected"),
            suspended: qualCount(r.profile.id, "suspended"),
            total: (qualsByProfile.get(r.profile.id) ?? []).length,
          },
          createdAt: r.profile.createdAt.toISOString(),
        };
      }),
    }, { headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    } });
  });
}
