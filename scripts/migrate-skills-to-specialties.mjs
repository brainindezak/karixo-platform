#!/usr/bin/env node
// ─── LEGACY SKILLS → SPECIALTY CLAIMS MIGRATION ────────────────────────────
// Deterministic, reviewable, re-runnable.
//
//   node --import tsx scripts/migrate-skills-to-specialties.mjs            (dry-run, default)
//   node --import tsx scripts/migrate-skills-to-specialties.mjs --apply    (writes)
// (the migration uses the SAME TS modules as the app — run it via tsx.)
//
// What it does:
//   1. For every specialist with non-empty `specialist_profiles.skills`, maps
//      each raw free-text entry to a canonical service via the SAME pure
//      mapping logic the unit tests exercise (src/core/specialist/
//      skills-mapping.ts) — exact match on normalized name / slug / svc_ id.
//      Nothing is fuzzy-matched and nothing is guessed.
//   2. The first mapped service (or an existing active claim) remains the
//      single primary. Additional mapped skills are retained only as inactive
//      historical claims; no migration path creates multiple active services.
//   3. A deterministic qualification row is ensured for the active primary
//      service via the shared engine (see ensureQualificationRows).
//   4. Unmapped skills → `specialist_skills_unmapped` (status 'unmapped') for
//      explicit admin review. NOTHING is deleted from `profile.skills`.
//   5. Finally, derived display cache `profile.skills` is re-derived from the
//      active claims — only with --apply.
//
// Idempotent: re-running inserts nothing twice (unique indexes + conflict
// handling both at SQL level and in the mapping table).

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const apply = process.argv.includes("--apply");

const { buildSkillIndex, mapSkill } = await import(resolve(root, "src/core/specialist/skills-mapping.ts"));

if (!process.env.DATABASE_URL) {
  console.error("[skills-migration] DATABASE_URL is not set — nothing to do (build-only environment).");
  process.exit(0);
}
const url = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1"].includes(url.hostname) && process.env.MIGRATION_ALLOW_REMOTE !== "1") {
  console.error("[skills-migration] refusing non-loopback host (set MIGRATION_ALLOW_REMOTE=1 to override).");
  process.exit(2);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  // Match only services a specialist can actually select: an active service
  // under an active, complete root → subcategory → optional group chain. This
  // also admits DB-created services without consulting the static seed.
  const svcRows = await client.query(`
    WITH RECURSIVE category_path(service_id,category_id,parent_id,all_active,depth) AS (
      SELECT s.id,c.id,c.parent_id,(s.is_active AND c.is_active),0
        FROM public.services s
        JOIN public.categories c ON c.id=s.category_id
       WHERE s.is_active=true
      UNION ALL
      SELECT path.service_id,c.id,c.parent_id,(path.all_active AND c.is_active),path.depth+1
        FROM public.categories c
        JOIN category_path path ON c.id=path.parent_id
       WHERE path.depth < 2
    ), selectable_service_ids AS (
      SELECT service_id
        FROM category_path
       GROUP BY service_id
      HAVING count(*) BETWEEN 2 AND 3
         AND bool_and(all_active)
         AND bool_or(parent_id IS NULL)
    )
    SELECT s.id,s.slug,s.name
      FROM public.services s
      JOIN selectable_service_ids selectable ON selectable.service_id=s.id
     WHERE s.is_active=true
     ORDER BY s.id
  `);
  const index = buildSkillIndex(svcRows.rows);
  const selectableServiceIds = svcRows.rows.map((row) => row.id);

  const specialists = await client.query(
    `SELECT id, skills FROM specialist_profiles WHERE jsonb_typeof(skills) = 'array' AND jsonb_array_length(skills) > 0`
  );
  console.log(`[skills-migration] specialists with skills: ${specialists.rows.length} (mode: ${apply ? "APPLY" : "dry-run"})`);

  let mapped = 0, ambiguous = 0, unmatched = 0;
  const unmappedSamples = [];

  for (const spec of specialists.rows) {
    const skills = Array.isArray(spec.skills) ? spec.skills : [];
    const claimIds = [];
    const unmappedRows = [];
    for (const raw of skills) {
      const outcome = mapSkill(String(raw), index);
      if (outcome.status === "mapped") { mapped++; claimIds.push(outcome.serviceId); }
      else if (outcome.status === "ambiguous") { ambiguous++; unmappedRows.push({ raw: String(raw), reason: `ambiguous:${outcome.candidateIds.join(",")}` }); }
      else { unmatched++; unmappedRows.push({ raw: String(raw), reason: "unmatched" }); }
    }

    if (apply) {
      await client.query("BEGIN");
      try {
        await client.query(`SELECT id FROM specialist_profiles WHERE id=$1 FOR UPDATE`, [spec.id]);
        const existingPrimary = await client.query(
          `SELECT claim.service_id
             FROM public.specialist_services claim
             LEFT JOIN public.service_booking_configs config
               ON config.specialist_id=claim.specialist_id
              AND config.service_id=claim.service_id
              AND config.is_active=true
            WHERE claim.specialist_id=$1
              AND claim.is_active=true
              AND claim.service_id=ANY($2::text[])
            ORDER BY coalesce(config.updated_at,claim.created_at) DESC,
                     claim.created_at DESC,claim.service_id DESC
            LIMIT 1`,
          [spec.id, selectableServiceIds]
        );
        const mappedServiceIds = [...new Set(claimIds)];
        const primaryServiceId = existingPrimary.rows[0]?.service_id ?? mappedServiceIds[0] ?? null;

        // Reconcile every existing active claim, including claims unrelated to
        // the free-text skills array. Preserve one selectable existing primary
        // where possible; otherwise promote only the first deterministically
        // mapped selectable service. Retire all other claims and their active
        // delivery settings before inserting/upserting the mapped history.
        await client.query(
          `UPDATE public.specialist_services
              SET is_active=false
            WHERE specialist_id=$1 AND is_active=true
              AND ($2::text IS NULL OR service_id<>$2::text)`,
          [spec.id, primaryServiceId]
        );
        await client.query(
          `UPDATE public.service_booking_configs
              SET is_active=false,updated_at=clock_timestamp()
            WHERE specialist_id=$1 AND is_active=true
              AND ($2::text IS NULL OR service_id<>$2::text)`,
          [spec.id, primaryServiceId]
        );

        for (const serviceId of mappedServiceIds) {
          const isPrimary = serviceId === primaryServiceId;
          await client.query(
            `INSERT INTO public.specialist_services
               (specialist_id,service_id,is_active,subcategory_ids)
             VALUES ($1,$2,$3,ARRAY[]::text[])
             ON CONFLICT (specialist_id,service_id)
             DO UPDATE SET is_active=EXCLUDED.is_active`,
            [spec.id, serviceId, isPrimary]
          );
        }
        for (const row of unmappedRows) {
          await client.query(
            `INSERT INTO specialist_skills_unmapped (specialist_id, raw_skill, status, review_note)
             VALUES ($1, $2, 'unmapped', $3)
             ON CONFLICT (specialist_id, raw_skill) DO NOTHING`,
            [spec.id, row.raw.slice(0, 300), row.reason]
          );
        }
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    } else {
      for (const row of unmappedRows.slice(0, 3)) {
        if (unmappedSamples.length < 20) unmappedSamples.push({ specialistId: spec.id, raw: row.raw, reason: row.reason });
      }
    }
  }

  console.log(`[skills-migration] mapped=${mapped} ambiguous=${ambiguous} unmatched=${unmatched}`);
  if (!apply && unmappedSamples.length) console.log("[skills-migration] sample unmapped:", JSON.stringify(unmappedSamples, null, 2));

  if (apply) {
    // Ensure qualification rows for every active claim via the shared,
    // deterministic engine (LOW + identity-approved → auto-approve; anything
    // else pending / review_required). Existing rows are never overwritten.
    const { db } = await import(resolve(root, "src/db/index.ts"));
    const { ensureQualificationRows } = await import(resolve(root, "src/core/trust/qualification-db.ts"));
    const { eq } = await import("drizzle-orm");
    const { specialistProfiles } = await import(resolve(root, "src/db/schema.ts"));
    const profiles = await db.select({ id: specialistProfiles.id, verificationStatus: specialistProfiles.verificationStatus }).from(specialistProfiles);
    const claims = await client.query(`SELECT DISTINCT specialist_id, service_id FROM specialist_services WHERE is_active`);
    const bySpecialist = new Map();
    for (const row of claims.rows) {
      const list = bySpecialist.get(row.specialist_id) ?? [];
      list.push(row.service_id);
      bySpecialist.set(row.specialist_id, list);
    }
    const { isIdentityApproved } = await import(resolve(root, "src/core/trust/identityStatus.ts"));
    for (const [specialistId, serviceIds] of bySpecialist) {
      const profile = profiles.find((p) => p.id === specialistId);
      await ensureQualificationRows(db, {
        specialistId,
        identityApproved: isIdentityApproved(profile?.verificationStatus),
        serviceIds,
      });
    }
    // Re-derive the display cache from active claims (single consistent rule).
    await client.query(`
      UPDATE specialist_profiles p
      SET skills = COALESCE((
        SELECT jsonb_agg(DISTINCT s.name)
        FROM specialist_services ss JOIN services s ON s.id = ss.service_id
        WHERE ss.specialist_id = p.id AND ss.is_active
      ), '[]'::jsonb)
    `);
    console.log("[skills-migration] qualification rows ensured + profile.skills re-derived from active claims.");
  } else {
    console.log("[skills-migration] dry-run only. Re-run with --apply to write.");
  }
} finally {
  await client.end();
}
