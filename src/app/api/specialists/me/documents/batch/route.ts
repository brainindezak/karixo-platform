import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { storedFiles, verificationDocuments } from "@/db/schema";
import { withCallerUser } from "../../../../_lib/slice";
import { requireCapability } from "../../../../_lib/capability";
import { resolveOwnedPrivateDocumentUrlIn, storedFileIdFromAccessPath } from "../../../../_lib/files";
import { withRlsUserTransaction } from "@/db/rls-identity";
import {
  drainQualificationReEvaluations,
  enqueueQualificationReEvaluation,
} from "@/core/trust/qualification-db";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { logActivity } from "@/app/api/_lib/activity";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { isDocumentType } from "@/db/service-requirements";
import { legacyIdentityUploadBlocked } from "@/core/trust/identityStatus";
import { isAllowedUploadMime } from "@/services/storage/file-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILES = 8;
const MAX_FILES_PER_TYPE = 3;
const MAX_BODY_BYTES = 8192;
const bodySchema = z.strictObject({
  documents: z.array(z.strictObject({
    documentType: z.string().refine(isDocumentType),
    fileUrl: z.string().min(1).max(500),
  })).min(1).max(MAX_FILES),
});

function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
  } });
}

async function readBoundedJson(req: NextRequest): Promise<unknown> {
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") ?? "")) return null;
  const declared = req.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) return null;
  const reader = req.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "", size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) return JSON.parse(text + decoder.decode());
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) return null;
      text += decoder.decode(part.value, { stream: true });
    }
  } catch { return null; }
  finally { void reader.cancel().catch(() => undefined); }
}

/**
 * Register a reviewed batch only after the specialist explicitly submits it.
 * The file bytes have already gone through /api/files/upload (signature,
 * structural validation and the configured malware-scan policy); this route binds only private, owned
 * verification uploads and inserts every document in one DB transaction.
 */
export async function POST(req: NextRequest) {
  return withCallerUser(req, async ({ callerUser }) => {
    const limited = await enforceRateLimit(req, "specialist:verification-batch", { max: 8, windowMs: 60_000 }, callerUser.user.id);
    if (limited) return limited;

    const parsed = bodySchema.safeParse(await readBoundedJson(req));
    if (!parsed.success) return json({ error: "VALIDATION_ERROR", message: "فهرست مدارک معتبر نیست" }, 400);
    if (callerUser.user.role !== "specialist") return json({ error: "FORBIDDEN" }, 403);

    const seenFiles = new Set<string>();
    const counts = new Map<string, number>();
    for (const item of parsed.data.documents) {
      const id = storedFileIdFromAccessPath(item.fileUrl.trim());
      const normalizedId = id?.toLowerCase();
      if (!normalizedId || seenFiles.has(normalizedId)) return json({ error: "INVALID_FILE", message: "هر فایل باید یک بار و از مسیر خصوصی بارگذاری شود" }, 400);
      seenFiles.add(normalizedId);
      const count = (counts.get(item.documentType) ?? 0) + 1;
      if (count > MAX_FILES_PER_TYPE) return json({ error: "TOO_MANY_FILES", message: "برای هر نوع مدرک حداکثر سه تصویر مجاز است" }, 400);
      counts.set(item.documentType, count);
    }

    const capGate = await requireCapability(callerUser, "documents", { allowDuringOnboarding: true });
    if (!capGate.ok) return capGate.res;

    try {
      const inserted = await withRlsUserTransaction(
        db,
        { kind: "user", subject: callerUser.user.id },
        async (tx) => {
          // Serialize this route with concurrent batches and legacy single-file
          // submissions. The owner profile is the stable lock for this upload set.
          const profileLock = await tx.execute(sql`SELECT id, verification_status AS "verificationStatus" FROM specialist_profiles WHERE id = ${capGate.specialistId} FOR UPDATE`);
          const lockRows = (profileLock as unknown as { rows?: Array<{ verificationStatus?: string | null }> }).rows ?? [];
          if (!lockRows.length) return { kind: "profile-missing" as const };

          // Identity already approved ⇒ the batch must not smuggle in legacy
          // national-card/selfie uploads next to the completed identity.
          // The whole batch is refused atomically (same rule as the
          // single-file route and the qualifications UI) so a mixed batch
          // can never half-land. Professional documents are unaffected.
          const profileStatus = lockRows[0]?.verificationStatus ?? null;
          if (parsed.data.documents.some((item) => legacyIdentityUploadBlocked(profileStatus, item.documentType))) {
            return { kind: "identity-verified" as const };
          }

          const types = [...new Set(parsed.data.documents.map((item) => item.documentType))];
          const pending = await tx.select({ documentType: verificationDocuments.documentType })
            .from(verificationDocuments)
            .where(and(
              eq(verificationDocuments.specialistId, capGate.specialistId),
              eq(verificationDocuments.status, "pending"),
              inArray(verificationDocuments.documentType, types),
            ));
          if (pending.length) return { kind: "pending" as const, types: [...new Set(pending.map((row) => row.documentType))] };

          const resolved: Array<{ documentType: string; fileUrl: string }> = [];
          for (const item of parsed.data.documents) {
            const fileId = storedFileIdFromAccessPath(item.fileUrl.trim());
            if (!fileId) return { kind: "invalid-file" as const };
            const [file] = await tx.select({ id: storedFiles.id, ownerUserId: storedFiles.ownerUserId,
              folder: storedFiles.folder, bucket: storedFiles.bucket, visibility: storedFiles.visibility,
              contentType: storedFiles.contentType })
              .from(storedFiles)
              .where(eq(storedFiles.id, fileId))
              .limit(1);
            const canonical = await resolveOwnedPrivateDocumentUrlIn(tx, item.fileUrl, callerUser.user.id);
            if (!file || !canonical || file.folder.toLowerCase() !== "verification" ||
                file.ownerUserId !== callerUser.user.id || file.bucket !== "documents" ||
                file.visibility !== "private" || !isAllowedUploadMime(file.contentType)) {
              return { kind: "invalid-file" as const };
            }
            resolved.push({ documentType: item.documentType, fileUrl: canonical });
          }

          const rows: Array<{ id: string; documentType: string; fileUrl: string; status: string; createdAt: string | Date }> = [];
          for (const item of resolved) {
            const result = await tx.execute(sql`
              INSERT INTO verification_documents (specialist_id, document_type, file_url, status)
              VALUES (${capGate.specialistId}, ${item.documentType}, ${item.fileUrl}, 'pending')
              RETURNING id, document_type AS "documentType", file_url AS "fileUrl", status,
                created_at AS "createdAt"
            `);
            const row = (result as unknown as { rows?: Array<typeof rows[number]> }).rows?.[0];
            if (!row) throw new Error("verification batch insert returned no row");
            rows.push(row);
          }
          // Transactional outbox (same tx as the evidence writes).
          await enqueueQualificationReEvaluation(
            tx as unknown as Parameters<typeof enqueueQualificationReEvaluation>[0],
            { specialistId: capGate.specialistId, reason: "document_submitted" }
          );
          return { kind: "ok" as const, rows };
        },
      );

      if (inserted.kind === "profile-missing") return json({ error: "NOT_FOUND" }, 404);
      if (inserted.kind === "pending") return json({ error: "DOCUMENT_REVIEW_PENDING", documentTypes: inserted.types }, 409);
      if (inserted.kind === "identity-verified") return json({ error: "IDENTITY_ALREADY_VERIFIED", message: "هویت شما قبلاً تأیید شده است؛ بارگذاری کارت ملی یا عکس سلفی برای احراز هویت دیگر لازم نیست." }, 409);
      if (inserted.kind === "invalid-file") return json({ error: "INVALID_FILE", message: "فایل باید بارگذاری خصوصی و متعلق به حساب شما باشد" }, 400);

      try {
        await drainQualificationReEvaluations(db, { specialistId: capGate.specialistId, limit: 10 });
      } catch { /* pending rows remain for the next drain */ }

      await logActivity({
        userId: callerUser.user.id,
        action: "verification_document_batch_submitted",
        entityType: "verification_document",
        metadata: { count: inserted.rows.length, documentTypes: [...new Set(inserted.rows.map((row) => row.documentType))] },
      });
      return json({ success: true, message: "مدارک برای بررسی ثبت شد", data: inserted.rows.map((row) => ({
        ...row,
        createdAt: new Date(row.createdAt).toISOString(),
      })) }, 201);
    } catch (error) {
      console.warn("Verification document batch failed", { code: safeServiceErrorCode(error) });
      return json({ error: "INTERNAL_ERROR", message: "ثبت مدارک با خطا مواجه شد؛ وضعیت را دوباره بررسی کنید" }, 500);
    }
  });
}
