// ─── SPECIALIST PROFILE PHOTO UPLOAD CONTRACT ───────────────────────────────
// Profile photos publish IMMEDIATELY for specialists, exactly like client
// avatars (public upload -> PATCH avatarUrl; personnel-photo 'profile'
// kind auto-approves + promotes in one transaction). The admin-review
// condition was removed end to end: upload-route staging, both profile
// PATCH rejections, direct-upload private staging, and the 0113/0145 DB
// publication guards (dropped by 0147; reports gain the 'specialist'
// entity type in 0146). The private identity portrait ('personal') keeps
// its pending-review path. The 0145 migration checks below pin the
// historical schema/grant contract those migrations introduced; later
// migrations supersede the runtime guards, not the historical files.
// No database is required by this suite.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  friendlyUploadCode,
  friendlyUploadFailure,
  UPLOAD_NETWORK_ERROR,
} from "@/core/utils/upload-error";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const compact = (value: string) => value.replace(/\s+/g, " ").trim();

function statement(source: string, marker: string) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `missing statement: ${marker}`);
  const end = source.indexOf(";--> statement-breakpoint", start);
  return source.slice(start, end === -1 ? undefined : end);
}

function expectAll(source: string, patterns: Array<[RegExp, string]>) {
  for (const [pattern, label] of patterns) {
    assert.match(source, pattern, label);
  }
}

function expectNone(source: string, patterns: Array<[RegExp, string]>) {
  for (const [pattern, label] of patterns) {
    assert.doesNotMatch(source, pattern, label);
  }
}

// ─── Migration 0145 + journal ───────────────────────────────────────────────

test("migration 0145 is journaled and binds profile-photo helpers to approved active specialists", () => {
  const journal = JSON.parse(read("drizzle/meta/_journal.json")) as {
    entries: Array<{ idx: number; when: number; tag: string }>;
  };
  const entry = journal.entries.find((item) => item.tag === "0145_specialist_profile_photo_upload_and_review");
  assert.ok(entry, "0145 migration is listed in drizzle/meta/_journal.json");
  assert.equal(entry.idx, 135);
  assert.equal(entry.when, 1799064006000);
  const entryIndex = journal.entries.findIndex((item) => item.tag === "0145_specialist_profile_photo_upload_and_review");
  assert.ok(entry.when > (journal.entries[entryIndex - 1]?.when ?? 0), "0145 is newer than its predecessor");
  assert.equal(journal.entries.at(-1)?.tag, "0147_specialist_avatar_immediate_publication");
  assert.equal(journal.entries.at(-1)?.idx, 137);
  assert.equal(journal.entries.at(-2)?.tag, "0146_reports_specialist_entity");
  assert.equal(journal.entries.at(-2)?.idx, 136);
  assert.ok((journal.entries.at(-1)?.when ?? 0) > entry.when, "0147 supersedes the 0145 publication guards");
  assert.ok(existsSync(join(process.cwd(), "drizzle/0146_reports_specialist_entity.sql")));
  assert.ok(existsSync(join(process.cwd(), "drizzle/0147_specialist_avatar_immediate_publication.sql")));
  assert.ok(existsSync(join(process.cwd(), "drizzle/0145_specialist_profile_photo_upload_and_review.sql")));

  const migration = read("drizzle/0145_specialist_profile_photo_upload_and_review.sql");
  const boundFn = statement(migration, "CREATE OR REPLACE FUNCTION public.karixo_rls_profile_photo_bound(");
  expectAll(boundFn, [
    [/p_file_id uuid,\s*p_owner_user_id text/, "bound helper takes explicit file + owner parameters"],
    [/RETURNS boolean\s+LANGUAGE sql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = pg_catalog, public, pg_temp/, "bound helper pins definer search path"],
    [/JOIN public\.specialist_profiles sp ON sp\.id=p\.specialist_id/, "bound helper joins the specialist profile"],
    [/JOIN public\.users u ON u\.id=sp\.user_id/, "bound helper joins the account row"],
    [/p\.file_id=p_file_id AND p\.photo_kind='profile' AND p\.status='approved'/, "bound helper requires an approved profile-kind photo row"],
    [/sp\.user_id=p_owner_user_id AND u\.role::text='specialist'/, "bound helper requires the matching specialist owner"],
    [/u\.is_active AND u\.deleted_at IS NULL AND u\.suspended_at IS NULL/, "inactive/deleted/suspended specialists do not authorize promotion"],
  ]);

  const approvedFn = statement(migration, "CREATE OR REPLACE FUNCTION public.karixo_rls_profile_photo_approved(");
  expectAll(approvedFn, [
    [/p_file_id uuid, p_owner_user_id text, p_bucket text, p_folder text,\s*p_content_type text, p_byte_size integer, p_visibility text/, "approved helper accepts row values explicitly"],
    [/p_file_id IS NOT NULL AND p_owner_user_id IS NOT NULL/, "approved helper rejects null identity"],
    [/p_bucket='avatars'/, "approved helper requires the avatars bucket"],
    [/lower\(coalesce\(p_folder,''\)\) IN \('avatar','avatars','profile'\)/, "approved helper accepts only the reviewed profile folders"],
    [/p_visibility='public'/, "approved helper only permits public visibility"],
    [/p_content_type IN \('image\/jpeg','image\/png','image\/webp'\)/, "approved helper limits content types"],
    [/p_byte_size BETWEEN 1 AND 5242880/, "approved helper enforces the 5 MiB photo bounds"],
    [/public\.karixo_rls_profile_photo_bound\(p_file_id,p_owner_user_id\)/, "approved helper delegates to the approved-bound-photo check"],
  ]);
  assert.doesNotMatch(approvedFn, /FROM public\.stored_files/,
    "approved helper never self-queries stored_files (safe in UPDATE WITH CHECK)");

  const metadataFn = statement(migration, "CREATE OR REPLACE FUNCTION public.karixo_rls_profile_photo_metadata_intact(");
  expectAll(metadataFn, [
    [/p_file_id uuid, p_owner_user_id text, p_bucket text, p_folder text,\s*p_content_type text, p_byte_size integer, p_object_key text/, "metadata helper compares every non-visibility field"],
    [/SECURITY DEFINER\s+SET search_path = pg_catalog, public, pg_temp/, "metadata helper pins definer search path"],
    [/FROM public\.stored_files f/, "metadata helper reads the pre-update snapshot"],
    [/f\.owner_user_id=p_owner_user_id/, "metadata helper pins owner"],
    [/f\.bucket=p_bucket/, "metadata helper pins bucket"],
    [/f\.folder=p_folder/, "metadata helper pins folder"],
    [/f\.content_type=p_content_type/, "metadata helper pins content type"],
    [/f\.byte_size=p_byte_size/, "metadata helper pins byte size"],
    [/f\.object_key=p_object_key/, "metadata helper pins object key"],
  ]);
  assert.doesNotMatch(metadataFn, /visibility/,
    "metadata helper intentionally ignores visibility, the sole promotable column");

  const helperGrants = statement(migration, "DO $profile_photo_helpers_backend$").replace(/''/g, "'");
  for (const [name, signature] of [
    ["karixo_rls_profile_photo_bound", "uuid,text"],
    ["karixo_rls_profile_photo_approved", "uuid,text,text,text,text,integer,text"],
    ["karixo_rls_profile_photo_metadata_intact", "uuid,text,text,text,text,integer,text"],
  ]) {
    assert.ok(migration.includes(
      `REVOKE ALL ON FUNCTION public.${name}(${signature}) FROM PUBLIC,authenticated;`),
      `${name} is revoked from browser roles`);
    assert.ok(migration.includes(
      `GRANT EXECUTE ON FUNCTION public.${name}(${signature}) TO karixo_runtime;`),
      `${name} is executable by runtime`);
    assert.match(helperGrants, new RegExp(
      `GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO karixo_backend_api;`),
      `${name} is executable by the backend role mirror`);
    assert.match(helperGrants, new RegExp(
      `GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO karixo_migrator;`),
      `${name} remains executable by migrator`);
  }
  assert.ok(migration.includes("DROP FUNCTION IF EXISTS public.karixo_rls_profile_photo_approved(uuid);"),
    "the superseded self-query overload is removed");
  assert.doesNotMatch(migration.replace(/--[^\n]*/g, ""), /\bTO\s+(?:PUBLIC|authenticated)\b/i,
    "0145 never creates a policy for browser/public roles");
});

test("0145 opens only the private specialist staging lane and column-scoped promotion", () => {
  const migration = read("drizzle/0145_specialist_profile_photo_upload_and_review.sql");

  const runtimeStage = statement(migration, "CREATE POLICY karixo_stored_files_private_avatar_insert ON public.stored_files");
  expectAll(runtimeStage, [
    [/FOR INSERT TO karixo_runtime/, "runtime staging policy is INSERT-only"],
    [/owner_user_id=public\.karixo_rls_user_id\(\)/, "staging row must belong to the caller"],
    [/public\.karixo_rls_is_specialist_account\(owner_user_id\)/, "only active specialist accounts may stage avatars"],
    [/bucket='avatars'/, "staging lands in the avatars bucket"],
    [/lower\(folder\) IN \('avatar','avatars','profile'\)/, "staging allows only profile-photo folders"],
    [/visibility='private'/, "staging is private"],
    [/content_type IN \('image\/jpeg','image\/png','image\/webp'\)/, "staging limits image formats"],
    [/byte_size BETWEEN 1 AND 5242880/, "staging enforces size bounds"],
  ]);
  assert.doesNotMatch(runtimeStage, /visibility='public'/,
    "runtime staging policy never authorizes a public insert");

  const backendStage = compact(statement(migration, "DO $stored_files_private_avatar_backend$").replace(/''/g, "'"));
  expectAll(backendStage, [
    [/IF EXISTS \(SELECT 1 FROM pg_catalog\.pg_roles WHERE rolname='karixo_backend_api'\)/, "backend mirror exists conditionally"],
    [/DROP POLICY IF EXISTS karixo_stored_files_private_avatar_insert_backend ON public\.stored_files/, "backend staging policy is replaceable"],
    [/CREATE POLICY karixo_stored_files_private_avatar_insert_backend ON public\.stored_files FOR INSERT TO karixo_backend_api WITH CHECK \(owner_user_id=public\.karixo_rls_user_id\(\) AND public\.karixo_rls_is_specialist_account\(owner_user_id\) AND bucket='avatars' AND lower\(folder\) IN \('avatar','avatars','profile'\) AND visibility='private' AND content_type IN \('image\/jpeg','image\/png','image\/webp'\) AND byte_size BETWEEN 1 AND 5242880\)/, "backend staging mirror matches the reviewed runtime bounds"],
  ]);

  assert.match(migration, /GRANT UPDATE\(visibility\) ON public\.stored_files TO karixo_runtime;/,
    "runtime gains only the visibility column for promotion");
  assert.doesNotMatch(migration, /GRANT UPDATE(?:\([^)]*\))? ON public\.stored_files TO karixo_runtime[^;]*,(?!\s*TO)/,
    "no extra stored_files columns are granted");

  const promoRuntime = statement(migration, "CREATE POLICY karixo_stored_files_profile_photo_approve ON public.stored_files");
  const runtimeUsing = promoRuntime.slice(promoRuntime.indexOf("USING ("), promoRuntime.indexOf("WITH CHECK ("));
  const runtimeCheck = promoRuntime.slice(promoRuntime.indexOf("WITH CHECK ("));
  expectAll(promoRuntime, [[/FOR UPDATE TO karixo_runtime/, "runtime promotion is UPDATE-only for runtime"]]);
  expectAll(runtimeUsing, [
    [/public\.karixo_rls_has_permission\('admin\.specialists\.verify'\)/, "promotion requires the verify permission in USING"],
    [/visibility='private'/, "only private staged rows are promotable"],
    [/bucket='avatars'/, "promotion is limited to the avatars bucket"],
    [/lower\(folder\) IN \('avatar','avatars','profile'\)/, "promotion folder bound"],
    [/content_type IN \('image\/jpeg','image\/png','image\/webp'\)/, "promotion MIME bound"],
    [/byte_size BETWEEN 1 AND 5242880/, "promotion size bound"],
    [/public\.karixo_rls_profile_photo_bound\(id,owner_user_id\)/, "promotion requires an approved bound profile photo"],
  ]);
  expectAll(runtimeCheck, [
    [/public\.karixo_rls_has_permission\('admin\.specialists\.verify'\)/, "promotion re-checks the verify permission in WITH CHECK"],
    [/visibility='public'/, "promotion result must be public"],
    [/bucket='avatars'/, "promotion cannot change bucket"],
    [/lower\(folder\) IN \('avatar','avatars','profile'\)/, "promotion cannot change folder"],
    [/content_type IN \('image\/jpeg','image\/png','image\/webp'\)/, "promotion cannot change content type"],
    [/byte_size BETWEEN 1 AND 5242880/, "promotion cannot change size"],
    [/public\.karixo_rls_profile_photo_bound\(id,owner_user_id\)/, "promotion WITH CHECK re-binds the photo"],
    [/public\.karixo_rls_profile_photo_metadata_intact\(id,owner_user_id,bucket,folder,content_type,byte_size,object_key\)/, "promotion WITH CHECK pins all non-visibility metadata"],
  ]);
  assert.equal((promoRuntime.match(/karixo_rls_has_permission\('admin\.specialists\.verify'\)/g) ?? []).length, 2,
    "the permission gate is present in both USING and WITH CHECK");

  const backendPromo = compact(statement(migration, "DO $stored_files_profile_photo_approve_backend$").replace(/''/g, "'"));
  expectAll(backendPromo, [
    [/GRANT UPDATE\(visibility\) ON public\.stored_files TO karixo_backend_api;/, "backend mirror gains only visibility UPDATE"],
    [/CREATE POLICY karixo_stored_files_profile_photo_approve_backend ON public\.stored_files FOR UPDATE TO karixo_backend_api USING \(public\.karixo_rls_has_permission\('admin\.specialists\.verify'\) AND visibility='private' AND bucket='avatars' AND lower\(folder\) IN \('avatar','avatars','profile'\) AND content_type IN \('image\/jpeg','image\/png','image\/webp'\) AND byte_size BETWEEN 1 AND 5242880 AND public\.karixo_rls_profile_photo_bound\(id,owner_user_id\)\) WITH CHECK \(/, "backend promotion USING matches runtime"],
    [/WITH CHECK \(public\.karixo_rls_has_permission\('admin\.specialists\.verify'\) AND visibility='public' AND bucket='avatars' AND lower\(folder\) IN \('avatar','avatars','profile'\) AND content_type IN \('image\/jpeg','image\/png','image\/webp'\) AND byte_size BETWEEN 1 AND 5242880 AND public\.karixo_rls_profile_photo_bound\(id,owner_user_id\) AND public\.karixo_rls_profile_photo_metadata_intact\(id,owner_user_id,bucket,folder,content_type,byte_size,object_key\)\)/, "backend promotion WITH CHECK pins metadata and public result"],
  ]);
});

test("0145 grants trust-center and photo_kind columns and completes review-only visibility", () => {
  const migration = read("drizzle/0145_specialist_profile_photo_upload_and_review.sql");

  const trustGrants = Object.fromEntries(
    [...migration.matchAll(/GRANT (SELECT|INSERT|UPDATE)\(([^)]+)\)\s+ON public\.specialist_private_profiles\s+TO karixo_runtime;/g)]
      .map((match) => [match[1], match[2].split(",").map((column) => column.trim())]),
  );
  assert.deepEqual(trustGrants, {
    SELECT: ["professional_trust_score", "professional_trust_breakdown", "professional_trust_updated_at"],
    INSERT: ["professional_trust_score", "professional_trust_breakdown", "professional_trust_updated_at", "updated_at"],
    UPDATE: ["professional_trust_score", "professional_trust_breakdown", "professional_trust_updated_at"],
  }, "trust-column grants exactly match the migration contract without widening to private finance/national columns");

  const trustBackend = compact(statement(migration, "DO $trust_center_column_grants_backend$"));
  expectAll(trustBackend, [
    [/GRANT SELECT\(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at\) ON public\.specialist_private_profiles TO karixo_backend_api;/, "backend trust SELECT mirror"],
    [/GRANT INSERT\(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at,updated_at\) ON public\.specialist_private_profiles TO karixo_backend_api;/, "backend trust INSERT mirror"],
    [/GRANT UPDATE\(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at\) ON public\.specialist_private_profiles TO karixo_backend_api;/, "backend trust UPDATE mirror"],
  ]);

  assert.match(migration, /GRANT INSERT\(photo_kind\) ON public\.specialist_personnel_photos TO karixo_runtime;/,
    "runtime gains INSERT on the 0126 photo_kind column");
  assert.doesNotMatch(migration, /GRANT[^;]*photo_kind[^;]*UPDATE/i,
    "photo_kind stays immutable after submission");

  const personnelBackend = compact(statement(migration, "DO $personnel_photo_kind_grants_backend$").replace(/''/g, "'"));
  expectAll(personnelBackend, [
    [/GRANT INSERT\(photo_kind\) ON public\.specialist_personnel_photos TO karixo_backend_api;/, "backend gains INSERT(photo_kind)"],
    [/DROP POLICY IF EXISTS karixo_specialist_personnel_photos_backend_insert ON public\.specialist_personnel_photos/, "backend insert policy is replaced"],
    [/CREATE POLICY karixo_specialist_personnel_photos_backend_insert ON public\.specialist_personnel_photos FOR INSERT TO karixo_backend_api WITH CHECK \(\s*status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL AND public\.karixo_rls_specialist_onboarding_service_ready\(public\.specialist_personnel_photos\.specialist_id\) AND \(/, "backend insert policy enforces pending review + service-ready setup"],
    [/\(photo_kind='personal' AND EXISTS\( SELECT 1 FROM public\.specialist_profiles sp JOIN public\.stored_files f ON f\.id=public\.specialist_personnel_photos\.file_id WHERE sp\.id=public\.specialist_personnel_photos\.specialist_id AND sp\.user_id=public\.karixo_rls_user_id\(\) AND f\.owner_user_id=sp\.user_id AND f\.bucket='documents' AND lower\(f\.folder\)='personnel-photo' AND f\.visibility='private' AND f\.content_type IN \('image\/jpeg','image\/png','image\/webp'\) AND f\.byte_size BETWEEN 1 AND 5242880 \)\)/, "personal kind stays bound to private documents/personnel-photo files"],
    [/OR \(photo_kind='profile' AND EXISTS\( SELECT 1 FROM public\.specialist_profiles sp JOIN public\.stored_files f ON f\.id=public\.specialist_personnel_photos\.file_id WHERE sp\.id=public\.specialist_personnel_photos\.specialist_id AND sp\.user_id=public\.karixo_rls_user_id\(\) AND f\.owner_user_id=sp\.user_id AND f\.bucket='avatars' AND lower\(f\.folder\) IN \('avatar','avatars','profile'\) AND f\.visibility='private' AND f\.content_type IN \('image\/jpeg','image\/png','image\/webp'\) AND f\.byte_size BETWEEN 1 AND 5242880 \)\)/, "profile kind stays bound to private avatars profile files"],
  ]);
  assert.doesNotMatch(personnelBackend, /specialist_onboarding_identity/,
    "backend personnel-photo policy does not require optional identity evidence");

  const visibilityFn = compact(statement(migration, "CREATE OR REPLACE FUNCTION public.karixo_rls_stored_file_visible("));
  expectAll(visibilityFn, [
    [/p_id uuid, p_owner_user_id text, p_bucket text, p_folder text, p_content_type text, p_visibility text/, "visibility helper keeps its explicit row-value signature"],
    [/WHEN p_visibility='public' THEN \(/, "public media definition is preserved"],
    [/WHEN p_owner_user_id=public\.karixo_rls_user_id\(\) THEN true/, "owners retain private-row access"],
    [/WHEN p_bucket='avatars' AND lower\(p_folder\) IN \('avatar','avatars','profile'\) AND p_content_type IN \('image\/jpeg','image\/png','image\/webp'\) AND public\.karixo_rls_has_permission\('admin\.specialists\.verify'\) AND EXISTS\(SELECT 1 FROM public\.specialist_personnel_photos p JOIN public\.specialist_profiles sp ON sp\.id=p\.specialist_id JOIN public\.users u ON u\.id=sp\.user_id WHERE p\.file_id=p_id AND p\.photo_kind='profile' AND sp\.user_id=p_owner_user_id AND u\.role::text='specialist' AND u\.is_active AND u\.deleted_at IS NULL AND u\.suspended_at IS NULL\) THEN true/, "verify staff may read only active-specialist bound private profile photos"],
    [/karixo_rls_identity_review_file_visible/, "identity-review visibility branch is preserved"],
  ]);
  assert.ok(migration.includes(
    "REVOKE ALL ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) FROM PUBLIC,authenticated;"),
    "visibility helper is revoked from browser roles");
  assert.ok(migration.includes(
    "GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_runtime;"),
    "visibility helper is executable by runtime");
  const visibilityGrants = statement(migration, "DO $stored_file_visibility_backend$");
  expectAll(visibilityGrants, [
    [/GRANT EXECUTE ON FUNCTION public\.karixo_rls_stored_file_visible\(uuid,text,text,text,text,text\) TO karixo_backend_api;/, "visibility helper backend grant"],
    [/GRANT EXECUTE ON FUNCTION public\.karixo_rls_has_permission\(text\) TO karixo_backend_api;/, "backend permission helper grant"],
    [/GRANT EXECUTE ON FUNCTION public\.karixo_rls_stored_file_visible\(uuid,text,text,text,text,text\) TO karixo_migrator;/, "visibility helper migrator grant"],
  ]);

  const runtimeGuard = statement(migration, "ALTER POLICY karixo_specialist_avatar_public_select_guard");
  expectAll(runtimeGuard, [
    [/NOT \(bucket = 'avatars' AND visibility = 'public'/, "guard targets public specialist avatars"],
    [/public\.karixo_rls_is_specialist_account\(owner_user_id\)/, "guard targets specialist-owned rows"],
    [/NOT public\.karixo_rls_profile_photo_approved\(id, owner_user_id, bucket, folder, content_type, byte_size, visibility\)/, "guard hides rows unless the exact row values are approved"],
  ]);

  const backendGuard = compact(statement(migration, "DO $specialist_avatar_backend_select_guard$").replace(/''/g, "'"));
  expectAll(backendGuard, [
    [/DROP POLICY IF EXISTS karixo_specialist_avatar_backend_public_select_guard ON public\.stored_files/, "backend guard is recreated for older databases"],
    [/CREATE POLICY karixo_specialist_avatar_backend_public_select_guard ON public\.stored_files AS RESTRICTIVE FOR SELECT TO karixo_backend_api USING \(NOT \(bucket = 'avatars' AND visibility = 'public' AND public\.karixo_rls_is_specialist_account\(owner_user_id\) AND NOT public\.karixo_rls_profile_photo_approved\(id, owner_user_id, bucket, folder, content_type, byte_size, visibility\)\)\)/, "backend restrictive guard mirrors runtime and hides unapproved public specialist avatars"],
  ]);
});

// ─── Adoption script grant mirror ───────────────────────────────────────────

test("adoption column grants exactly mirror 0145 without widening private columns", () => {
  const adoption = read("scripts/adopt-runflare-postgres.mjs");
  const start = adoption.indexOf("const postBaselineColumnGrants = [");
  assert.ok(start >= 0, "adoption baseline column grants array exists");
  const tail = adoption.slice(start);
  const end = tail.indexOf("\n];");
  assert.ok(end > 0);
  const block = tail.slice(0, end).replace(/\/\/[^\n]*/g, "");
  const grants = [...block.matchAll(/\{\s*table:\s*"([^"]+)",\s*privilege:\s*"([^"]+)",(?:\s*\/\/[^\n]*\n)*\s*columns:\s*\[([\s\S]*?)\],?\s*\}/g)]
    .map((match) => ({
      key: `${match[1]}:${match[2]}`,
      columns: [...match[3].matchAll(/"([^"]+)"/g)].map((column) => column[1]),
    }));
  const byKey = Object.fromEntries(grants.map((grant) => [grant.key, grant.columns]));

  assert.deepEqual(byKey["specialist_personnel_photos:INSERT"], [
    "id", "specialist_id", "file_id", "photo_kind", "status", "reviewed_by",
    "rejection_reason", "reviewed_at", "submitted_at", "created_at",
  ], "adoption personnel-photo INSERT includes 0126 photo_kind");
  assert.deepEqual(byKey["specialist_personnel_photos:UPDATE"], [
    "status", "reviewed_by", "rejection_reason", "reviewed_at",
  ], "adoption keeps personnel-photo UPDATE review-column scoped");
  assert.deepEqual(byKey["specialist_private_profiles:SELECT"], [
    "specialist_id", "address", "onboarding_state", "profile_completion_score", "last_verification_at",
    "professional_trust_score", "professional_trust_breakdown", "professional_trust_updated_at",
  ], "adoption mirrors the 0080+0145 trust-center SELECT list");
  assert.deepEqual(byKey["specialist_private_profiles:INSERT"], [
    "specialist_id", "address", "onboarding_state",
    "professional_trust_score", "professional_trust_breakdown", "professional_trust_updated_at", "updated_at",
  ], "adoption mirrors the 0080+0145 trust-center INSERT list");
  assert.deepEqual(byKey["specialist_private_profiles:UPDATE"], [
    "address", "national_code", "birth_date", "onboarding_state", "updated_at",
    "professional_trust_score", "professional_trust_breakdown", "professional_trust_updated_at",
  ], "adoption mirrors the 0080+0145 trust-center UPDATE list");

  for (const key of [
    "specialist_private_profiles:SELECT",
    "specialist_private_profiles:INSERT",
    "specialist_private_profiles:UPDATE",
  ]) {
    assert.ok(byKey[key], `${key} exists in adoption grants`);
  }
  assert.equal(grants.filter((grant) => grant.key.startsWith("specialist_private_profiles:")).length, 3,
    "no unexpected specialist_private_profiles column grant is added");
  assert.doesNotMatch(block, /"commission_rate"|"national_code"[^\]]*SELECT/,
    "adoption never widens commission/national-code column access");
});

// ─── Runtime authorization and review-only promotion ────────────────────────

test("stored-file authorization serves private specialist profile photos only to owner or verify staff", () => {
  const files = read("src/app/api/_lib/files.ts");
  const branchStart = files.indexOf("// Specialist profile photos are staged privately");
  assert.ok(branchStart >= 0, "private profile-photo authorization branch exists");
  const branchEnd = files.indexOf('if (file.bucket !== "documents"', branchStart);
  assert.ok(branchEnd > branchStart, "profile-photo branch precedes the generic private-document branch");
  const branch = files.slice(branchStart, branchEnd);

  expectAll(branch, [
    [/if \(file\.bucket === "avatars" && \["avatar", "avatars", "profile"\]\.includes\(folder\) &&/, "branch is limited to avatars profile folders"],
    [/\["image\/jpeg", "image\/png", "image\/webp"\]\.includes\(file\.contentType\)/, "branch limits content types"],
    [/file\.byteSize >= 1 && file\.byteSize <= 5242880/, "branch enforces size bounds"],
    [/eq\(specialistPersonnelPhotos\.fileId, file\.id\)/, "authorization binds the exact stored file"],
    [/eq\(specialistPersonnelPhotos\.photoKind, "profile"\)/, "authorization requires a profile-kind photo record"],
    [/eq\(specialistProfiles\.userId, file\.ownerUserId\)/, "photo record must belong to the file owner"],
    [/eq\(users\.role, "specialist"\)/, "owner account must still be a specialist"],
    [/eq\(users\.isActive, true\)/, "owner account must be active"],
    [/sql`\$\{users\.deletedAt\} IS NULL`/, "deleted accounts are rejected"],
    [/sql`\$\{users\.suspendedAt\} IS NULL`/, "suspended accounts are rejected"],
    [/if \(!profilePhoto\) return null;/, "unbound files are denied"],
    [/if \(file\.ownerUserId === caller\.id\) return file;/, "the owner may read their own staged photo"],
    [/if \(!isStaffRole\(caller\.role\) \|\| caller\.mustChangePassword\) return null;/, "staff must pass role and password-change gate"],
    [/resolvePermissionsForUser\(caller\)/, "staff permissions are resolved server-side"],
    [/permissions\.includes\("\*"\) \|\| permissions\.includes\("admin\.specialists\.verify"\) \? file : null;/, "only wildcard/verify staff may read for review"],
  ]);
  assert.ok(files.indexOf('if (file.visibility === "public")') < branchStart,
    "public media early-return remains intact before the private branch");
});

test("admin verify staff still gate identity-portrait review; profile photos publish immediately", () => {
  const route = read("src/app/api/admin/specialists/[id]/personnel-photo/[photoId]/review/route.ts");
  expectAll(route, [
    [/withStaffAccess\(req, "admin\.specialists\.verify"/, "review route is permission-gated"],
    [/const result = await db\.transaction\(async \(tx\) => \{/, "review + promotion are atomic in one transaction"],
    [/\.where\(eq\(specialistPersonnelPhotos\.specialistId, specialistId\)\)[\s\S]*?\.for\("update"\)/, "latest photo is locked for review"],
    [/latest\.id !== photoId \|\| latest\.status !== "pending"/, "only the pending exact photo can be reviewed"],
    [/if \(action === "approve" && latest\.photoKind === "profile"\) \{[\s\S]*?await tx\.update\(storedFiles\)\.set\(\{ visibility: "public" \}\)[\s\S]*?eq\(storedFiles\.id, latest\.fileId\), eq\(storedFiles\.bucket, "avatars"\)[\s\S]*?await tx\.update\(users\)\.set\(\{ avatarUrl: accessUrlForFile\(latest\.fileId\)/, "approval promotes only the bound avatar file and updates the profile avatar"],
    [/recomputeProfessionalTrustForOwner\(specialistId\)/, "trust score recomputes after commit"],
  ]);
  assert.doesNotMatch(route, /latest\.photoKind !== "profile"[\s\S]{0,200}visibility: "public"/,
    "personal photos are never promoted by approval");

  const uploadRoute = read("src/app/api/files/upload/route.ts");
  expectAll(uploadRoute, [
    [/folder !== "avatar" && folder !== "avatars" && folder !== "profile"/, "avatar folders are exempt from the specialist service-ready upload gate"],
    [/Stored file registration unconfirmed/, "registration failure remains a distinct 503 path"],
  ]);
  expectNone(uploadRoute, [
    [/specialistProfilePhotoStaging/, "no private staging lane remains for specialist avatars"],
    [/error: "PHOTO_REVIEW_REQUIRED"/, "the upload route never demands photo review"],
  ]);
  assert.match(uploadRoute, /export async function POST/);
  assert.doesNotMatch(uploadRoute, /export async function (?:GET|HEAD|PUT|PATCH|DELETE)/,
    "upload route exports POST only (diagnostic GET/HEAD yields Next.js 405)");

  const directRoute = read("src/app/api/files/direct/route.ts");
  assert.doesNotMatch(directRoute, /intent\.folder === 'avatars' && user\.role === 'specialist'/,
    "direct-upload completion does not stage specialist avatars privately");
  assert.match(directRoute, /bucket === 'attachments' \? 'private' : 'public'/,
    "direct uploads publish avatars publicly for every role");

  const usersProfile = read("src/app/api/users/profile/route.ts");
  assert.doesNotMatch(usersProfile, /error: "PHOTO_REVIEW_REQUIRED"/,
    "users/profile publishes specialist avatars immediately (no review rejection)");
  assert.match(usersProfile, /isSafeAvatarUrl\(input\.avatarUrl\)/,
    "avatar values still pass the shared safety rule");

  const specialistsMe = read("src/app/api/specialists/me/route.ts");
  assert.doesNotMatch(specialistsMe, /error: "PHOTO_REVIEW_REQUIRED"/,
    "specialists/me publishes specialist avatars immediately (no review rejection)");
  assert.match(specialistsMe, /storedFileIdFromAccessPath\(body\.avatarUrl\)/,
    "specialists/me validates avatar URLs with the shared rule");

  const personnel = read("src/app/api/specialists/me/personnel-photo/route.ts");
  expectAll(personnel, [
    [/const isProfile = photoKind === "profile"/, "endpoint distinguishes the profile kind"],
    [/status: isProfile \? "approved" : "pending"/, "profile-kind photos are approved immediately at insert"],
    [/tx\.update\(users\)\.set\(\{ avatarUrl: accessUrlForFile\(file\.id\)/, "profile-kind submission promotes users.avatarUrl in the same transaction"],
    [/if \(photoKind === "personal"\) \{[\s\S]*?SERVICE_CONFIGURATION_REQUIRED/, "the service-ready gate remains for identity portraits only"],
    [/if \(pending && photoKind === "personal"\)/, "the pending-review block applies to identity portraits only"],
  ]);
});

// ─── Client error hardening ─────────────────────────────────────────────────

test("friendly upload failures turn gateway HTML/codes into Persian guidance", () => {
  assert.equal(
    friendlyUploadFailure(503, undefined, "UPLOAD_OUTCOME_UNCONFIRMED"),
    "نتیجهٔ بارگذاری تأیید نشد؛ فایل را در گفتگو یا پرونده بررسی کنید",
  );
  assert.equal(friendlyUploadFailure(503, "  پیام سرور  ", "UPLOAD_FAILED"), "پیام سرور");
  const unknownCode = friendlyUploadFailure(503, undefined, "GATEWAY_HTML_<html>");
  assert.match(unknownCode, /[\u0600-\u06FF]/, "unknown codes still receive Persian guidance");
  assert.doesNotMatch(unknownCode, /GATEWAY_HTML|<html>|503/,
    "raw HTML/status never leaks to the client message");
  assert.match(friendlyUploadFailure(405, null, null), /[\u0600-\u06FF]/);
  assert.match(friendlyUploadFailure(502, null, null), /[\u0600-\u06FF]/);
  assert.match(friendlyUploadFailure(504, null, null), /[\u0600-\u06FF]/);
  assert.match(friendlyUploadFailure(401, undefined, undefined), /نشست/);
  assert.match(friendlyUploadFailure(403, undefined, undefined), /دسترسی/);
  assert.match(friendlyUploadFailure(404, undefined, undefined), /بارگذاری/);
  assert.match(friendlyUploadFailure(408, undefined, undefined), /زمان پاسخ/);
  assert.match(friendlyUploadFailure(413, undefined, undefined), /۵ مگابایت/);
  assert.match(friendlyUploadFailure(429, undefined, undefined), /درخواست/);
  assert.match(friendlyUploadFailure(500, undefined, undefined), /خطای سرور/);
  assert.match(friendlyUploadFailure(200, undefined, undefined), /پاسخ نامعتبر/);
  assert.equal(friendlyUploadCode("UPLOAD_SCAN_UNAVAILABLE"),
    "بررسی امنیتی فایل در دسترس نیست؛ بارگذاری برای امنیت شما متوقف شد. لطفاً بعداً دوباره تلاش کنید");
  assert.equal(friendlyUploadCode("toString"), null, "prototype keys are not treated as codes");
  assert.equal(friendlyUploadCode(undefined), null);
  assert.match(UPLOAD_NETWORK_ERROR, /[\u0600-\u06FF]/);
  assert.doesNotMatch(UPLOAD_NETWORK_ERROR, /TypeError|fetch|Failed/i);

  const source = read("src/core/utils/upload-error.ts");
  expectAll(source, [
    [/Object\.hasOwn\(UPLOAD_CODE_MESSAGES, code\)/, "code lookup is prototype-safe"],
    [/UPLOAD_SCAN_UNAVAILABLE/, "scan-unavailable code has Persian guidance"],
    [/UPLOAD_OUTCOME_UNCONFIRMED/, "registration-unconfirmed code has Persian guidance"],
    [/PHOTO_REVIEW_PENDING/, "photo review pending code has Persian guidance"],
    [/PHOTO_REVIEW_REQUIRED/, "photo review required code has Persian guidance"],
  ]);
});

test("every browser upload path parses responses defensively and never surfaces raw gateway output", () => {
  const image = read("src/core/utils/image.ts");
  expectAll(image, [
    [/import \{ friendlyUploadFailure \} from "\.\/upload-error";/, "image helper imports the central mapper"],
    [/const data = await res\.json\(\)\.catch\(\(\) => null\) as \{/, "response JSON is parsed defensively"],
    [/message: friendlyUploadFailure\(res\.status, data\?\.message, data\?\.error\)/, "uploadImageDetailed maps status/code to Persian"],
    [/message: "اتصال به سرور برقرار نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید"/, "network failures return Persian guidance"],
  ]);
  assert.doesNotMatch(image, /res\.json\(\);/, "image upload never calls unguarded res.json()");

  const legacyStorage = read("src/core/services/storageService.ts");
  expectAll(legacyStorage, [
    [/import \{ friendlyUploadFailure, UPLOAD_NETWORK_ERROR \} from "@\/core\/utils\/upload-error";/, "legacy storage service uses central mapper"],
    [/const body = await res\.json\(\)\.catch\(\(\) => null\) as \{/, "legacy storage parses defensively"],
    [/if \(!res\.ok \|\| !body\?\.success \|\| typeof body\.data\?\.url !== "string"\)/, "legacy storage validates the API envelope"],
    [/error: friendlyUploadFailure\(res\.status, body\?\.message, body\?\.error\)/, "legacy storage maps failures to Persian"],
    [/error: UPLOAD_NETWORK_ERROR/, "legacy storage maps network errors to Persian"],
  ]);
  assert.doesNotMatch(legacyStorage, /res\.json\(\);|data\.error \|\|/, "legacy storage never parses blindly or displays raw codes");

  const profilePage = read("src/app/profile/page.tsx");
  expectAll(profilePage, [
    [/import \{ processImage, uploadImageDetailed, type ProcessedImage \} from "@\/core\/utils\/image";/, "profile page uses detailed image upload"],
    [/import \{ friendlyUploadFailure \} from "@\/core\/utils\/upload-error";/, "profile page imports friendly failures"],
    [/uploadImageDetailed\(processed\.blob, "avatars", authHeaders\)/, "specialist avatar uses the public avatars lane like clients"],
    [/body: JSON\.stringify\(\{ avatarUrl: url \}\)/, "avatarUrl is PATCHed immediately after the public upload"],
    [/fetch\("\/api\/users\/profile"/, "avatar is saved through the shared profile endpoint"],
    [/ذخیره تصویر انجام نشد؛ لطفاً دوباره تلاش کنید/, "avatar save failures carry a Persian fallback"],
    [/const data = await res\.json\(\)\.catch\(\(\) => null\) as \{ success\?: boolean; message\?: string \} \| null;/, "avatar save/remove parse defensively"],
    [/if \(res\.ok && data\?\.success === true\)/, "avatar save/remove require explicit success"],
    [/const data = await res\.json\(\)\.catch\(\(\) => null\) as \{[\s\S]*?data\?: \{ firstName\?: string; lastName\?: string; email\?: string \};/, "profile save parses defensively"],
    [/showToast\("error", "ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید"\)/, "profile network failure is Persian"],
  ]);
  const profileUploadStart = profilePage.indexOf("const handleAvatarChange = async");
  const profileUploadEnd = profilePage.indexOf("const handleAvatarRemove = async", profileUploadStart);
  assert.ok(profileUploadStart >= 0 && profileUploadEnd > profileUploadStart);
  assert.doesNotMatch(profilePage.slice(profileUploadStart, profileUploadEnd), /res\.json\(\);/,
    "profile avatar upload path never uses unguarded res.json()");
  assert.doesNotMatch(profilePage, /photoKind: "profile"/,
    "shared profile page never submits review-queue photos");

  const specialistProfile = read("src/app/specialist/profile/page.tsx");
  expectAll(specialistProfile, [
    [/import \{ processImage, uploadImageDetailed \} from "@\/core\/utils\/image";/, "specialist profile uses detailed upload"],
    [/import \{ friendlyUploadFailure \} from "@\/core\/utils\/upload-error";/, "specialist profile imports friendly failures"],
    [/uploadImageDetailed\(processed\.blob, "avatars", authHeaders\)/, "specialist profile uploads to the public avatars lane"],
    [/body: JSON\.stringify\(\{ avatarUrl: url \}\)/, "specialist profile PATCHes avatarUrl immediately"],
    [/const data = await res\.json\(\)\.catch\(\(\) => null\) as \{ success\?: boolean; message\?: string \} \| null;/, "specialist profile parses the avatar save defensively"],
    [/if \(res\.ok && data\?\.success === true\)/, "specialist profile requires explicit success"],
    [/friendlyUploadFailure\(res\.status, data\?\.message\)/, "specialist profile avatar errors are Persian"],
  ]);
  assert.doesNotMatch(specialistProfile, /uploadImage\(/, "specialist profile never bypasses detailed upload parsing");
  const specialistUploadStart = specialistProfile.indexOf("const handleAvatarChange = async");
  const specialistUploadEnd = specialistProfile.indexOf("const handleAvatarRemove = async", specialistUploadStart);
  assert.ok(specialistUploadStart >= 0 && specialistUploadEnd > specialistUploadStart);
  assert.doesNotMatch(specialistProfile.slice(specialistUploadStart, specialistUploadEnd), /res\.json\(\);/,
    "specialist avatar upload path never uses unguarded res.json()");
  assert.doesNotMatch(specialistProfile, /photoKind: "profile"/,
    "specialist profile page never submits review-queue photos");
  assert.doesNotMatch(specialistProfile, /avatarPending/,
    "no pending-review avatar state remains on the specialist profile page");

  const chat = read("src/app/chat/page.tsx");
  expectAll(chat, [
    [/import \{ friendlyUploadFailure \} from "@\/core\/utils\/upload-error";/, "chat imports friendly failures"],
    [/const data = await res\.json\(\)\.catch\(\(\) => null\) as \{[\s\S]*?data\?: \{ id\?: string; contentType\?: string; private\?: boolean \};/, "chat parses upload response defensively"],
    [/if \(res\.ok && data\?\.success && typeof data\.data\?\.id === "string"/, "chat requires explicit success envelope"],
    [/friendlyUploadFailure\(res\.status, data\?\.message, data\?\.error\)/, "chat maps gateway failures to Persian"],
    [/showToast\("error", "ارتباط با سرور برقرار نشد؛ وضعیت فایل را در گفتگو بررسی کنید"\)/, "chat network failure is Persian"],
  ]);
  const chatUploadStart = chat.indexOf("const handleAttachment = async");
  assert.ok(chatUploadStart >= 0, "chat upload helper exists");
  const chatUploadEnd = chat.indexOf("\n  const ", chatUploadStart + 10);
  assert.doesNotMatch(chat.slice(chatUploadStart, chatUploadEnd), /res\.json\(\);/,
    "chat upload path never uses unguarded res.json()");

  const createRequest = read("src/app/client/create-request/page.tsx");
  expectAll(createRequest, [
    [/import \{ processImage, uploadImageDetailed, type ProcessedImage \} from "@\/core\/utils\/image";/, "create-request uses detailed image upload"],
    [/import \{ friendlyUploadFailure \} from "@\/core\/utils\/upload-error";/, "create-request imports friendly failures"],
    [/const data = await res\.json\(\)\.catch\(\(\) => null\) as \{[\s\S]*?data\?: \{ url\?: string \};/, "create-request parses non-image uploads defensively"],
    [/failureMessage = friendlyUploadFailure\(res\.status, data\?\.message, data\?\.error\)/, "create-request maps upload failures to Persian"],
    [/showToast\("error", "اتصال به سرور برقرار نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید"\)/, "create-request network failure is Persian"],
  ]);
  assert.doesNotMatch(createRequest, /showToast\("error", "فایل نامعتبر است"\)/, "create-request no longer mislabels network errors as invalid files");
  const createUploadStart = createRequest.indexOf("const uploadAttachment = async");
  const createUploadEnd = createRequest.indexOf("const handleSubmit = async", createUploadStart);
  assert.ok(createUploadStart >= 0 && createUploadEnd > createUploadStart);
  assert.doesNotMatch(createRequest.slice(createUploadStart, createUploadEnd), /res\.json\(\);/,
    "create-request upload path never uses unguarded res.json()");

  const verification = read("src/app/specialist/verification/SpecialistOnboardingVerification.tsx");
  expectAll(verification, [
    [/import \{ friendlyUploadFailure \} from "@\/core\/utils\/upload-error";/, "verification onboarding imports friendly failures"],
    [/const body = await response\.json\(\)\.catch\(\(\) => null\) as \{[\s\S]*?data\?: \{ url\?: string \};/, "verification photo upload parses defensively"],
    [/setPhotoMessage\(friendlyUploadFailure\(response\.status, body\?\.message, body\?\.error\)\);/, "verification photo errors are mapped to Persian"],
  ]);
  assert.doesNotMatch(verification, /response\.json\(\);|errorMessage\[body\?\.error\]/, "verification onboarding never parses blindly or shows raw codes");

  const documentSubmission = read("src/app/specialist/verification/document-submission.tsx");
  expectAll(documentSubmission, [
    [/import \{ friendlyUploadFailure \} from "@\/core\/utils\/upload-error";/, "document submission imports friendly failures"],
    [/const payload = await response\.json\(\)\.catch\(\(\) => null\) as \{[\s\S]*?data\?: \{ url\?: string \};/, "document upload parses defensively"],
    [/throw new Error\(friendlyUploadFailure\(response\.status, payload\?\.message, payload\?\.error\)\);/, "document upload errors are Persian"],
  ]);
  assert.doesNotMatch(documentSubmission, /response\.json\(\);/, "document upload never parses blindly");

  const trustPage = read("src/app/specialist/trust/page.tsx");
  expectAll(trustPage, [
    [/import \{ uploadImageDetailed \} from "@\/core\/utils\/image";/, "identity page uses detailed upload"],
    [/uploadImageDetailed\(file, "verification", authHeaders\)/, "identity page stages service documents securely"],
    [/if \(!url\) \{ setMessage\(uploadMessage \|\| "بارگذاری مدرک انجام نشد؛ دوباره تلاش کنید\."\); return; \}/, "identity page uses the friendly upload detail"],
    [/const body = await res\.json\(\)\.catch\(\(\) => null\) as \{ success\?: boolean; message\?: string \} \| null;/, "identity page parses document submission defensively"],
    [/res\.ok && body\?\.success === true/, "identity page requires explicit submission success"],
  ]);
  assert.doesNotMatch(trustPage, /photoKind: "profile"/,
    "profile photo submission lives on /specialist/profile and /profile, not the identity page");
});

// ─── Migrations 0146 (reports) + 0147 (immediate avatar publication) ────────

test("migration 0146 lets customers report specialist profiles (entity_type specialist)", () => {
  const migration = read("drizzle/0146_reports_specialist_entity.sql");
  expectAll(migration, [
    [/DROP POLICY IF EXISTS karixo_reports_runtime_insert ON public\.reports/, "runtime insert policy is replaced"],
    [/entity_type IN \('user','message','review','offer','specialist'\)/, "runtime insert accepts the specialist entity type"],
    [/DROP POLICY IF EXISTS karixo_reports_backend_insert ON public\.reports/, "backend insert policy is replaced"],
    [/entity_type IN \(''user'',''message'',''review'',''offer'',''specialist''\)/, "backend insert mirror accepts the specialist entity type"],
    [/status::text='pending' AND reviewed_by IS NULL AND review_note IS NULL AND reviewed_at IS NULL/, "new reports still start pending and unreviewed"],
  ]);
  assert.doesNotMatch(migration, /CREATE POLICY karixo_reports_runtime_(?:select|update)/,
    "0146 does not widen report read/update policies");
});

test("migration 0147 drops the avatar publication guards and opens immediate profile inserts", () => {
  const migration = read("drizzle/0147_specialist_avatar_immediate_publication.sql");
  expectAll(migration, [
    [/DROP POLICY IF EXISTS karixo_specialist_avatar_public_insert_guard ON public\.stored_files/, "runtime public-insert guard dropped"],
    [/DROP POLICY IF EXISTS karixo_specialist_avatar_public_select_guard ON public\.stored_files/, "runtime public-select guard dropped"],
    [/DROP POLICY IF EXISTS karixo_specialist_avatar_backend_public_insert_guard ON public\.stored_files/, "backend public-insert guard dropped"],
    [/DROP POLICY IF EXISTS karixo_specialist_avatar_backend_public_select_guard ON public\.stored_files/, "backend public-select guard dropped"],
    [/photo_kind='profile' AND status='approved' AND reviewed_at IS NOT NULL/, "profile-kind inserts are approved immediately (runtime)"],
    [/photo_kind='personal' AND status='pending' AND reviewed_at IS NULL/, "personal-kind inserts stay pending for review (runtime)"],
    [/f\.visibility IN \('private','public'\)/, "profile files may be private-staged or already public"],
    // The 0128 write-guard trigger and the 0121 review-state CHECK were the
    // other two layers still demanding pending+private+reviewer for every
    // insert; 0147 replaces both with per-kind semantics (a live disposable
    // run proved the route otherwise 503s with ERRCODE 42501 / 23514).
    [/CREATE OR REPLACE FUNCTION public\.karixo_specialist_personnel_photo_write_guard\(\)/, "write-guard trigger replaced with per-kind rules"],
    [/NEW\.photo_kind='profile' AND \(NEW\.status<>'approved' OR NEW\.reviewed_at IS NULL\)/, "guard requires approved+reviewed_at for profile inserts"],
    [/DROP CONSTRAINT IF EXISTS specialist_personnel_photos_review_state_check/, "review-state CHECK recreated for self-approved profile rows"],
    [/status='approved' AND reviewed_at IS NOT NULL AND rejection_reason IS NULL AND \(reviewed_by IS NOT NULL OR photo_kind='profile'\)/, "CHECK allows reviewed_by NULL only for profile approvals"],
  ]);
  assert.equal(
    (migration.match(/karixo_rls_specialist_onboarding_service_ready/g) ?? []).length,
    3,
    "the service-ready requirement remains only on the personal branches (runtime + backend policies + write guard)",
  );
  assert.doesNotMatch(migration, /TO\s+(?:PUBLIC|authenticated)\b/i,
    "0147 never creates a policy for browser/public roles");
});

// ─── Merged specialist «پروفایل» page + navigation naming ────────────────────

test("specialist profile and account settings are one layered page; settings route redirects; nav names/icons swapped", () => {
  const page = read("src/app/specialist/profile/page.tsx");
  expectAll(page, [
    [/title="پروفایل"/, "the single merged page is titled پروفایل"],
    [/اطلاعات حرفه‌ای/, "professional layer heading present"],
    [/id="settings"/, "settings layer anchor present"],
    [/id="settings-section-title"[^>]*>تنظیمات</, "settings layer is titled تنظیمات"],
    [/href="#settings"/, "page header jumps to the settings layer"],
    [/applySettings\(p\)/, "the single load populates settings state"],
    [/handleSettingsSave/, "settings save handler lives on the merged page"],
    [/ذخیره تنظیمات/, "settings save button present"],
    [/id="work-start"/, "work hours merged into the page"],
    [/id="min-project-price"/, "pricing merged into the page"],
    [/id="private-address"/, "private address merged into the page"],
  ]);
  expectNone(page, [
    [/\/specialist\/settings/, "merged page never links back to the split settings route"],
    [/تنظیمات حساب/, "the old split-section name is gone from the merged page"],
  ]);

  const settingsRoute = read("src/app/specialist/settings/page.tsx");
  expectAll(settingsRoute, [
    [/redirect\("\/specialist\/profile#settings"\)/, "old settings route redirects to the merged page's settings layer"],
  ]);

  const navbar = read("src/components/layout/Navbar.tsx");
  expectAll(navbar, [
    [/href="\/specialist\/profile"[\s\S]{0,600}?<User size=\{15\}[\s\S]{0,200}?پروفایل/, "specialist menu entry renamed پروفایل carries the user icon"],
    [/href="\/profile"[\s\S]{0,600}?<Settings size=\{15\}[\s\S]{0,200}?تنظیمات/, "shared entry renamed تنظیمات carries the settings icon"],
  ]);
  expectNone(navbar, [
    [/پروفایل و تنظیمات/, "the old shared label is gone"],
    [/href="\/specialist\/settings"/, "navbar no longer links the split settings route"],
  ]);

  const bottomNav = read("src/components/layout/BottomNav.tsx");
  expectAll(bottomNav, [
    [/href: "\/specialist\/profile#settings", icon: <Settings size=\{20\} \/>/, "bottom-nav تنظیمات deep-links the settings layer"],
    [/href: "\/specialist\/profile", icon: <User size=\{20\} \/>/, "bottom-nav پروفایل entry keeps the user icon"],
  ]);
});
