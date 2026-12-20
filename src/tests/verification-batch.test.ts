// ─── VERIFICATION DOCUMENT BATCH + SCOPED REVIEW ACCESS ─────────────────────
// Contract checks for the client-local selection → private uploads → one
// atomic document registration flow, plus the separately granted staging
// identity-review permission. No database is required by this suite.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pilotDecisionMaker, pilotReviewer } from "@/services/identity/pilot-config";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const route = read("src/app/api/specialists/me/documents/batch/route.ts");
const singleRoute = read("src/app/api/specialists/me/documents/route.ts");
const uploadRoute = read("src/app/api/files/upload/route.ts");
const component = read("src/app/specialist/verification/document-submission.tsx");
const authorization = read("src/app/api/_lib/authorization.ts");
const rbac = read("src/db/rbacSeed.ts");
const identityShared = read("src/app/api/identity/_shared.ts");
const supportPage = read("src/app/support/desk/(panel)/identity/page.tsx");
const classicPilotPage = read("src/app/identity-verification/review/page.tsx");
const adminReviewRoute = read("src/app/api/admin/specialists/[id]/documents/[docId]/review/route.ts");
const adminSpecialistRoute = read("src/app/api/admin/specialists/route.ts");
const adminSpecialistPage = read("src/app/admin/(panel)/specialists/page.tsx");
const identityEvidenceRls = read("drizzle/0111_identity_review_evidence_rls.sql");
const identityAdminDocumentRoute = read("src/app/api/identity/admin/document/[caseId]/route.ts");
const identityAdminRoute = read("src/app/api/identity/admin/route.ts");
const identityReviewPanel = read("src/app/identity-verification/review/review-panel.tsx");
const stepUpIntent = read("src/app/api/auth/stepup/_intent.ts");
const stepUpService = read("src/services/auth/step-up-service.ts");
const totpStepUpRoute = read("src/app/api/auth/stepup/totp/verify/route.ts");
const pilotConfig = read("src/services/identity/pilot-config.ts");

let passed = 0;
function check(name: string, condition: boolean) {
  assert.ok(condition, name);
  passed++;
  console.log(`✅ ${name}`);
}

// Bounded, strict contract and server-side access checks.
check("batch body is bounded and accepts only a strict document array", /MAX_BODY_BYTES\s*=\s*8192/.test(route) && /z\.strictObject\(/.test(route) && /documents:\s*z\.array\(/.test(route) && /\.max\(MAX_FILES\)/.test(route));
check("batch route rate-limits, requires a specialist, and gates the documents capability", route.includes("specialist:verification-batch") && /callerUser\.user\.role\s*!==\s*"specialist"/.test(route) && /requireCapability\(callerUser,\s*"documents",\s*\{\s*allowDuringOnboarding:\s*true\s*\}\)/.test(route));
check("batch registration validates normalized unique private owned verification files", route.includes("storedFileIdFromAccessPath") && route.includes("normalizedId = id?.toLowerCase()") && route.includes("resolveOwnedPrivateDocumentUrlIn") && route.includes('file.folder.toLowerCase() !== "verification"') && route.includes('file.ownerUserId !== callerUser.user.id') && route.includes('file.visibility !== "private"'));
check("all batch inserts and pending checks share a transaction and profile lock", route.includes("withRlsUserTransaction") && route.includes("FOR UPDATE") && route.includes('eq(verificationDocuments.status, "pending")') && route.includes("INSERT INTO verification_documents"));
check("single-file and multi-file submission serialize on the same profile and reject pending replacements", singleRoute.includes("FOR UPDATE") && singleRoute.includes('eq(verificationDocuments.status, "pending")') && route.includes("FOR UPDATE") && route.includes("DOCUMENT_REVIEW_PENDING"));
check("verification uploads verify structure on every storage backend and preserve production/scanner fail-closed behavior", uploadRoute.includes("const verificationEvidence = folder === \"verification\"") && uploadRoute.includes("provider === \"disk\" || verificationEvidence") && uploadRoute.includes("validateFileFormat(buf, mime)") && uploadRoute.includes("isProductionRuntime() || hasConfiguredScanner() || scanPolicy !== \"allow-unscanned\""));

// The browser queues files locally; uploads and registration happen only after
// an explicit final submit, and the server receives one batch request.
const addFilesStart = component.indexOf("const addFiles =");
const submitStart = component.indexOf("const submit =");
check("selection creates local previews without uploading", addFilesStart >= 0 && submitStart > addFilesStart && !component.slice(addFilesStart, submitStart).includes("uploadOne("));
check("final submission uploads through private storage, then calls only the batch endpoint", component.includes('form.append("folder", "verification")') && component.includes("/api/specialists/me/documents/batch") && !component.includes('fetch("/api/specialists/me/documents",'));
check("component retains uploaded handles on failure and verifies saved rows before clearing the queue", component.includes("uploadedUrl") && component.includes("if (!persisted)") && component.includes("setPending([])"));
check("classic admin list and review UI address each uploaded row by its UUID", adminSpecialistRoute.includes("id: verificationDocuments.id") && adminSpecialistPage.includes("encodeURIComponent(doc.id)") && adminSpecialistPage.includes("key={doc.id}") && adminReviewRoute.includes("verificationDocuments.id") && adminReviewRoute.includes("verificationDocuments.status"));
check("only reviewers receive classic private file handles, while pilot-linked evidence stays on its scoped route", adminSpecialistRoute.includes('staff.ctx.permissions.includes("admin.specialists.verify")') && adminSpecialistRoute.includes("pilotLinkedFileUrls") && adminSpecialistRoute.includes("!pilotCredentialLinked") && adminSpecialistRoute.includes("fileUrl: privateOwnedVerificationFile ?") && adminSpecialistPage.includes('doc.status === "pending" && doc.fileUrl') && adminSpecialistPage.includes("مشاهدهٔ فایل خصوصی"));
check("document rejection requires an actionable reason in both the reviewer UI and canonical API, and persists it for the specialist", adminReviewRoute.includes('if (action === "reject" && !note)') && adminReviewRoute.includes("rejectionReason: action === \"reject\" ? note : null") && adminSpecialistPage.includes("documentReviewNote.trim()") && adminSpecialistPage.includes("note: reviewNote") && adminSpecialistPage.includes("رد همه مدارک در انتظار با دلیل بالا"));
check("a reviewed rejection can be resubmitted while duplicate pending submissions remain blocked", singleRoute.includes('eq(verificationDocuments.status, "pending")') && route.includes('eq(verificationDocuments.status, "pending")') && !singleRoute.includes('eq(verificationDocuments.status, "rejected")') && component.includes('currentDocs.some((doc) => doc.status === "pending")'));
check("legacy type-based review fails closed when multiple pending files need UUID-scoped decisions", adminReviewRoute.includes("matchingDocs.length > 1") && adminReviewRoute.includes("AMBIGUOUS_DOCUMENT_TYPE") && adminReviewRoute.includes("eq(verificationDocuments.id, doc.id)"));
check("support evidence RLS is limited to an explicitly permitted active pilot document review", identityEvidenceRls.includes("karixo_rls_identity_review_document_visible") && identityEvidenceRls.includes("karixo_rls_identity_review_file_visible") && identityEvidenceRls.includes("pc.credential_type='DOCUMENT'") && identityEvidenceRls.includes("v.kind='PROFESSIONAL'") && identityEvidenceRls.includes("v.status='MANUAL_REVIEW'") && identityEvidenceRls.includes("to_regclass('public.identity_verification_cases') IS NULL"));
check("support identity reviewers can read only private verification files linked to that pilot case", identityEvidenceRls.includes("p_bucket='documents' AND lower(p_folder) IN ('verification','documents','document','files')") && identityEvidenceRls.includes("p_content_type IN ('image/jpeg','image/png','image/webp','image/gif','application/pdf')") && identityEvidenceRls.includes("public.karixo_rls_identity_review_file_visible(p_id,p_owner_user_id)"));
check("pilot staff database reads bind the verified reviewer to RLS and retain allowlist-gated file access", identityAdminDocumentRoute.includes("runWithRlsUserIdentity") && identityAdminRoute.includes("runWithRlsUserIdentity") && identityAdminDocumentRoute.includes('v.status=\'MANUAL_REVIEW\'') && identityAdminDocumentRoute.includes('pc.credential_type=\'DOCUMENT\''));
check("support step-up is restricted to scoped reads and cannot authorize review decisions", stepUpIntent.includes('["case-read", "change-read", "document"]') && stepUpIntent.includes('["admin","super_admin","moderator"].includes(user.role)') && stepUpService.includes('action.type === "case-read" || action.type === "change-read" || action.type === "document"') && stepUpService.includes("u.role='support_agent'") && stepUpService.includes("support.identity.review") && stepUpService.includes("admin.specialists.verify") && identityShared.includes("pilotDecisionMaker"));
check("support identity UI is read-only and staff-only actions remain behind the staged decision flag", identityReviewPanel.includes("canDecide") && identityReviewPanel.includes("allowPasskey") && identityReviewPanel.includes("canDecide&&(mode") && identityReviewPanel.includes("queueReady&&canDecide") && identityReviewPanel.includes('detail.professional?.credential_type==="DOCUMENT"') && classicPilotPage.includes("pilotDecisionMaker") && supportPage.includes("pilotDecisionMaker") && totpStepUpRoute.includes("runWithRlsUserIdentity"));

// Support identity review is a separate explicit permission, never inherited
// from ordinary support ticket access. Pilot environment + reviewer allowlist
// still apply to both page entry points and the shared identity API.
const supportPermissions = authorization.match(/support_agent:\s*\[([\s\S]*?)\n\s*\],/i)?.[1] ?? "";
check("support identity review permission is catalogued but not built into every support-agent account", rbac.includes('key: "support.identity.review"') && !supportPermissions.includes("support.identity.review"));
check("identity review accepts verifier or explicitly granted scoped support access", authorization.includes('requireStaffAccess(req, "admin.specialists.verify")') && authorization.includes('requireStaffAccess(req, "support.identity.review")'));
check("removed identity-review wrapper stays absent; pilot APIs use the live require guard", !authorization.includes("withIdentityReviewAccess") && identityShared.includes("requireIdentityReviewAccess"));
check("identity API and both review pages retain scoped permission and staging allowlist gates", identityShared.includes("requireIdentityReviewAccess") && identityShared.includes("identityTargetAttested") && identityShared.includes("pilotDecisionMaker") && identityShared.includes("pilotReviewer") && supportPage.includes("support.identity.review") && supportPage.includes("pilotReviewer") && classicPilotPage.includes("requireServerPagePermission") && classicPilotPage.includes("pilotReviewer") && pilotConfig.includes("IDENTITY_STAGING_DECISION_IDS"));

const pilotEnv = {
  KARIXO_IDENTITY_PILOT: "isolated-staging",
  CONTEXT: "deploy-preview",
  IDENTITY_STAGING_REVIEWER_IDS: "  support-reviewer-1,admin-reviewer-2,admin-decision-1,moderator-decision-2  ",
  IDENTITY_STAGING_DECISION_IDS: "admin-decision-1,moderator-decision-2,decision-only-admin",
};
check("support reviewer requires both a support role and explicit reviewer ID allowlist", pilotReviewer(pilotEnv, "support-reviewer-1", "support_agent") && !pilotReviewer(pilotEnv, "not-enrolled", "support_agent") && !pilotReviewer(pilotEnv, "support-reviewer-1", "client"));
check("support reviewer stays read-only while decisions require an independently allowlisted reviewer role", !pilotDecisionMaker(pilotEnv, "support-reviewer-1", "support_agent") && !pilotDecisionMaker(pilotEnv, "admin-decision-1", "support_agent") && pilotDecisionMaker(pilotEnv, "admin-decision-1", "admin") && !pilotDecisionMaker(pilotEnv, "decision-only-admin", "admin") && !pilotDecisionMaker(pilotEnv, "not-enrolled", "admin"));

console.log(`\nVerification batch/review access contracts: ${passed} passed`);
