import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { storedFiles, verificationDocuments } from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { requireCapability } from "../../../_lib/capability";
import { logActivity } from "../../../_lib/activity";
import { resolveOwnedPrivateDocumentUrlIn, storedFileIdFromAccessPath } from "../../../_lib/files";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { withRlsUserTransaction } from "@/db/rls-identity";
import {
  drainQualificationReEvaluations,
  enqueueQualificationReEvaluation,
} from "@/core/trust/qualification-db";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { ALLOWED_DOCUMENT_TYPES } from "@/db/service-requirements";
import { legacyIdentityUploadBlocked } from "@/core/trust/identityStatus";
import { isAllowedUploadMime } from "@/services/storage/file-limits";

// ─── SPECIALIST VERIFICATION DOCUMENTS ─────────────────────────────────────
// POST /api/specialists/me/documents
//   { documentType, fileUrl }  → adds a document pending staff review.
// Files themselves go through the global upload endpoint (/api/files/upload).
//
// `stored_files` and `verification_documents` are both RLS-protected. The
// upload must be resolved and the document inserted inside the same
// transaction that carries the caller's verified identity; a global `db`
// lookup sees no row and turns every valid upload into a 400.

// One definition, shared with the verification form the specialist fills in and
// with the `document_type` CHECK constraint added in migration 0032 — the
// accepted types, their labels and their descriptions can no longer diverge.
const ALLOWED_TYPES: readonly string[] = ALLOWED_DOCUMENT_TYPES;

function validationError(message: string) {
  return NextResponse.json(
    { error: "VALIDATION_ERROR", message },
    { status: 400 }
  );
}

export async function POST(req: NextRequest) {
  return withCallerUser(req, async ({ callerUser }) => {
    const limited = await enforceRateLimit(req, "specialist:verification-document", { max: 12, windowMs: 60_000 }, callerUser.user.id);
    if (limited) return limited;
    // ── Central capability gate (F-2 remediation) ────────────────────────
    // The gate is the OUTER authorization check and runs BEFORE the request
    // body is parsed (defense in depth: an unauthorized caller cannot
    // consume server resources to parse a malicious body). The gate reads
    // only the SESSION and the database, so it does not need the body.
    //
    // The `documents` capability is baseline (enabled at registration), so
    // the gate is functionally a no-op for legitimate specialists in the
    // middle of verification. Its job is to refuse `ACCOUNT_BLOCKED`
    // explicitly: a suspended account that still has a live session
    // cookie cannot upload documents while suspended. The session cookie
    // is independent of `users.suspendedAt`; `requireCallerUser` already
    // re-checks suspension (returning 401), but the central gate is the
    // single source of truth and is defense-in-depth on top.
    const capGate = await requireCapability(callerUser, "documents", { allowDuringOnboarding: true });
    if (!capGate.ok) return capGate.res;
    const profileId = capGate.specialistId;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return validationError("بدنه درخواست معتبر نیست");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return validationError("بدنه درخواست معتبر نیست");
    }

    const input = body as Record<string, unknown>;
    const documentType = String(input.documentType ?? "");
    const fileUrl = String(input.fileUrl ?? "").trim();

    if (!ALLOWED_TYPES.includes(documentType)) {
      return validationError("نوع مدرک معتبر نیست");
    }
    if (!fileUrl || fileUrl.length > 500) {
      return validationError("فایل مدرک معتبر نیست");
    }

    try {
      const result = await withRlsUserTransaction(
        db,
        { kind: "user", subject: callerUser.user.id },
        async (tx) => {
          // Match the batch endpoint's owner lock so two tabs cannot submit a
          // replacement while an earlier copy of this type is still pending.
          const locked = await tx.execute(sql`SELECT id, verification_status AS "verificationStatus" FROM specialist_profiles WHERE id = ${profileId} FOR UPDATE`);
          const lockRows = (locked as unknown as { rows?: Array<{ verificationStatus?: string | null }> }).rows ?? [];
          if (!lockRows.length) return { kind: "profile-missing" as const };
          // The legacy identity-document path closes the moment the identity
          // is approved (live Shahkar + PersonInfo, or legacy review). A
          // national-card/selfie upload after that point could only ever
          // contradict the completed identity, so it is refused here — the
          // same rule the qualifications UI applies. Professional documents
          // (license, certificate) are unaffected.
          if (legacyIdentityUploadBlocked(lockRows[0]?.verificationStatus, documentType)) {
            return { kind: "identity-verified" as const };
          }
          const pending = await tx.select({ id: verificationDocuments.id })
            .from(verificationDocuments)
            .where(and(
              eq(verificationDocuments.specialistId, profileId),
              eq(verificationDocuments.documentType, documentType),
              eq(verificationDocuments.status, "pending"),
            ))
            .limit(1);
          if (pending.length) return { kind: "pending" as const };

          const fileId = storedFileIdFromAccessPath(fileUrl);
          if (!fileId) return { kind: "invalid-file" as const };
          const [file] = await tx.select({ id: storedFiles.id, ownerUserId: storedFiles.ownerUserId,
            folder: storedFiles.folder, bucket: storedFiles.bucket, visibility: storedFiles.visibility,
            contentType: storedFiles.contentType })
            .from(storedFiles)
            .where(eq(storedFiles.id, fileId))
            .limit(1);
          const privateUrl = await resolveOwnedPrivateDocumentUrlIn(tx, fileUrl, callerUser.user.id);
          if (!file || !privateUrl || file.ownerUserId !== callerUser.user.id ||
              file.folder.toLowerCase() !== "verification" || file.bucket !== "documents" ||
              file.visibility !== "private" || !isAllowedUploadMime(file.contentType)) {
            return { kind: "invalid-file" as const };
          }

          // Drizzle 0.45 writes every column on INSERT (omitted ones become
          // `default`). verification_documents deliberately grants the runtime
          // role only the four caller-owned columns, so the generated statement
          // is rejected with 42501. Keep the column-level boundary and write
          // exactly the columns the route is allowed to set.
          const insertResult = await tx.execute(sql`
            insert into verification_documents (specialist_id, document_type, file_url, status)
            values (${profileId}, ${documentType}, ${privateUrl}, 'pending')
            returning id, document_type as "documentType", file_url as "fileUrl",
              status, created_at as "createdAt"
          `);
          const [inserted] = (insertResult as unknown as {
            rows: Array<{
              id: string;
              documentType: string;
              fileUrl: string;
              status: string;
              // Raw Drizzle executes keep timestamptz values as strings (the
              // driver's raw query config disables date parsing).
              createdAt: string | Date;
            }>;
          }).rows;
          if (!inserted) throw new Error("Verification document insert returned no row");
          // Transactional outbox: enqueue in the SAME tx as the evidence
          // write so the re-evaluation event can never be lost.
          await enqueueQualificationReEvaluation(
            tx as unknown as Parameters<typeof enqueueQualificationReEvaluation>[0],
            { specialistId: profileId, reason: "document_submitted" }
          );
          return { kind: "ok" as const, inserted };
        }
      );

      if (result.kind === "profile-missing") {
        return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 });
      }
      if (result.kind === "pending") {
        return NextResponse.json({ error: "DOCUMENT_REVIEW_PENDING", message: "برای این نوع مدرک، نسخه‌ای در انتظار بررسی است" }, { status: 409 });
      }
      if (result.kind === "identity-verified") {
        return NextResponse.json({ error: "IDENTITY_ALREADY_VERIFIED", message: "هویت شما قبلاً تأیید شده است؛ بارگذاری کارت ملی یا عکس سلفی برای احراز هویت دیگر لازم نیست." }, { status: 409 });
      }
      if (result.kind === "invalid-file") {
        return validationError(
          "مدرک باید از مسیر بارگذاری خصوصی کاریکسو باشد"
        );
      }

      const { inserted } = result;
      // Post-commit drain (best-effort at the response layer): failures stay
      // recorded as pending/failed outbox rows, never silently dropped.
      try {
        await drainQualificationReEvaluations(db, { specialistId: profileId, limit: 10 });
      } catch { /* pending rows remain for the next drain */ }
      await logActivity({
        userId: callerUser.user.id,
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
          createdAt: new Date(inserted.createdAt).toISOString(),
        },
      });
    } catch (error) {
      // Never expose driver messages or bound SQL values. A DB/internal
      // failure is a server error, not a validation failure.
      console.error("Verification document submission failed", {
        code: safeServiceErrorCode(error),
      });
      return NextResponse.json(
        {
          error: "INTERNAL_ERROR",
          message: "ثبت مدرک با خطا مواجه شد؛ دوباره تلاش کنید",
        },
        { status: 500 }
      );
    }
  });
}
