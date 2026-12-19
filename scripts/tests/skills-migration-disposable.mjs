#!/usr/bin/env node
// Exercises the real legacy-skills migration only against the acceptance
// runner's private PostgreSQL database. The runner supplies DATABASE_URL; this
// test refuses any non-loopback target and always removes its synthetic rows.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, 'isolated DATABASE_URL is required');
assert.ok(['localhost', '127.0.0.1'].includes(new URL(databaseUrl).hostname),
  'skills migration integration test refuses non-loopback databases');

const db = new pg.Client({ connectionString: databaseUrl });
await db.connect();
const suffix = randomUUID().replaceAll('-', '');
const userKeep = `skills-migration-keep-${suffix}`;
const userPromote = `skills-migration-promote-${suffix}`;
const profileKeep = `skills-migration-keep-profile-${suffix}`;
const profilePromote = `skills-migration-promote-profile-${suffix}`;
const root = `skills-migration-root-${suffix}`;
const subcategory = `skills-migration-subcategory-${suffix}`;
const group = `skills-migration-group-${suffix}`;
const inactiveGroup = `skills-migration-inactive-group-${suffix}`;
const primaryService = `svc_skills_migration_primary_${suffix}`;
const extraService = `svc_skills_migration_extra_${suffix}`;
const mappedServiceA = `svc_skills_migration_map_a_${suffix}`;
const mappedServiceB = `svc_skills_migration_map_b_${suffix}`;
const inactiveService = `svc_skills_migration_inactive_${suffix}`;
const primaryName = `Primary service ${suffix}`;
const extraName = `Existing extra service ${suffix}`;
const mappedNameA = `Mapped service A ${suffix}`;
const mappedNameB = `Mapped service B ${suffix}`;
const inactiveName = `Inactive service ${suffix}`;
const skillInputs = [mappedNameA, mappedNameB, inactiveName, `Unmatched free text ${suffix}`];
const phones = [1, 2].map((offset) => `09${String(Date.now() + offset).slice(-9)}`);

function runMigration(apply = false) {
  const result = spawnSync(process.execPath, [
    '--import', 'tsx', 'scripts/migrate-skills-to-specialties.mjs', ...(apply ? ['--apply'] : []),
  ], { cwd: process.cwd(), env: process.env, encoding: 'utf8' });
  assert.equal(result.status, 0,
    `legacy skill migration ${apply ? 'apply' : 'dry-run'} failed:\n${result.stdout}\n${result.stderr}`);
  return `${result.stdout}\n${result.stderr}`;
}

try {
  await db.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$3,'specialist',true,true,now()),($2,$4,'specialist',true,true,now())`,
    [userKeep, userPromote, phones[0], phones[1]]);
  await db.query(`INSERT INTO public.specialist_profiles(id,user_id,skills,verification_status,is_available)
    VALUES ($1,$3,$5::jsonb,'approved',true),($2,$4,$5::jsonb,'approved',true)`,
    [profileKeep, profilePromote, userKeep, userPromote, JSON.stringify(skillInputs)]);
  await db.query(`INSERT INTO public.categories(id,name,slug,parent_id,is_active)
    VALUES ($1,$2,$3,NULL,true),($4,$5,$6,$1,true),($7,$8,$9,$4,true),($10,$11,$12,$4,false)`,
    [root, `Root ${suffix}`, root, subcategory, `Subcategory ${suffix}`, subcategory,
      group, `Group ${suffix}`, group, inactiveGroup, `Inactive group ${suffix}`, inactiveGroup]);
  await db.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active)
    VALUES ($1,$2,$3,$4,100,true),($5,$6,$7,$8,100,true),($9,$2,$10,$11,100,true),
      ($12,$6,$13,$14,100,true),($15,$16,$17,$18,100,false)`,
    [primaryService, subcategory, primaryName, `primary-${suffix}`,
      extraService, group, extraName, `extra-${suffix}`,
      mappedServiceA, mappedNameA, `mapped-a-${suffix}`,
      mappedServiceB, mappedNameB, `mapped-b-${suffix}`,
      inactiveService, inactiveGroup, inactiveName, `inactive-${suffix}`]);
  await db.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active)
    VALUES ($1,$2,true),($1,$3,false)`, [profileKeep, primaryService, extraService]);
  await db.query(`INSERT INTO public.service_booking_configs(specialist_id,service_id,is_active)
    VALUES ($1,$2,true),($1,$3,true),($1,$4,true),($5,$4,true),($5,$6,true)`,
    [profileKeep, primaryService, extraService, mappedServiceA, profilePromote, mappedServiceB]);

  const beforeDryRun = await db.query(`SELECT p.id,p.skills,
      coalesce(jsonb_agg(jsonb_build_object('service_id',ss.service_id,'is_active',ss.is_active)
        ORDER BY ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL),'[]'::jsonb) AS claims
    FROM public.specialist_profiles p LEFT JOIN public.specialist_services ss ON ss.specialist_id=p.id
    WHERE p.id=ANY($1::text[]) GROUP BY p.id`, [[profileKeep, profilePromote]]);
  const dryRunOutput = runMigration(false);
  assert.match(dryRunOutput, /dry-run only/);
  const afterDryRun = await db.query(`SELECT p.id,p.skills,
      coalesce(jsonb_agg(jsonb_build_object('service_id',ss.service_id,'is_active',ss.is_active)
        ORDER BY ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL),'[]'::jsonb) AS claims
    FROM public.specialist_profiles p LEFT JOIN public.specialist_services ss ON ss.specialist_id=p.id
    WHERE p.id=ANY($1::text[]) GROUP BY p.id`, [[profileKeep, profilePromote]]);
  assert.deepEqual(afterDryRun.rows, beforeDryRun.rows, 'dry-run makes no claim or cache changes');

  const appliedOutput = runMigration(true);
  assert.match(appliedOutput, /qualification rows ensured \+ profile\.skills re-derived/);

  const keepClaims = await db.query(`SELECT service_id,is_active FROM public.specialist_services
    WHERE specialist_id=$1 ORDER BY service_id`, [profileKeep]);
  assert.deepEqual(keepClaims.rows, [
    { service_id: extraService, is_active: false },
    { service_id: mappedServiceA, is_active: false },
    { service_id: mappedServiceB, is_active: false },
    { service_id: primaryService, is_active: true },
  ], 'the existing selectable primary survives while all other and newly mapped claims stay inactive');
  assert.deepEqual((await db.query(`SELECT skills FROM public.specialist_profiles WHERE id=$1`, [profileKeep])).rows[0].skills,
    [primaryName], 'the profile display cache mirrors only the active primary');

  const promotedClaims = await db.query(`SELECT service_id,is_active FROM public.specialist_services
    WHERE specialist_id=$1 ORDER BY service_id`, [profilePromote]);
  assert.deepEqual(promotedClaims.rows, [
    { service_id: mappedServiceA, is_active: true },
    { service_id: mappedServiceB, is_active: false },
  ], 'only the first deterministically mapped selectable service becomes primary when no primary exists');
  assert.equal((await db.query(`SELECT count(*)::int AS count FROM public.specialist_services
    WHERE specialist_id=ANY($1::text[]) AND service_id=$2`, [[profileKeep, profilePromote], inactiveService])).rows[0].count,
    0, 'inactive catalog services are never claimed from legacy free text');

  const configs = await db.query(`SELECT specialist_id,service_id,is_active FROM public.service_booking_configs
    WHERE specialist_id=ANY($1::text[]) ORDER BY specialist_id,service_id`, [[profileKeep, profilePromote]]);
  const configByKey = new Map(configs.rows.map((row) => [`${row.specialist_id}:${row.service_id}`, row.is_active]));
  assert.equal(configByKey.get(`${profileKeep}:${primaryService}`), true);
  assert.equal(configByKey.get(`${profileKeep}:${extraService}`), false);
  assert.equal(configByKey.get(`${profileKeep}:${mappedServiceA}`), false);
  assert.equal(configByKey.get(`${profilePromote}:${mappedServiceA}`), true);
  assert.equal(configByKey.get(`${profilePromote}:${mappedServiceB}`), false);

  const unmapped = await db.query(`SELECT specialist_id,raw_skill,status FROM public.specialist_skills_unmapped
    WHERE specialist_id=ANY($1::text[]) ORDER BY specialist_id,raw_skill`, [[profileKeep, profilePromote]]);
  assert.equal(unmapped.rowCount, 4, 'inactive-service names and unknown legacy text remain reviewable');
  assert.ok(unmapped.rows.every((row) => row.status === 'unmapped'));

  const beforeReplay = await db.query(`SELECT p.id,p.skills,
      coalesce(jsonb_agg(jsonb_build_object('service_id',ss.service_id,'is_active',ss.is_active)
        ORDER BY ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL),'[]'::jsonb) AS claims
    FROM public.specialist_profiles p LEFT JOIN public.specialist_services ss ON ss.specialist_id=p.id
    WHERE p.id=ANY($1::text[]) GROUP BY p.id`, [[profileKeep, profilePromote]]);
  runMigration(true);
  const afterReplay = await db.query(`SELECT p.id,p.skills,
      coalesce(jsonb_agg(jsonb_build_object('service_id',ss.service_id,'is_active',ss.is_active)
        ORDER BY ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL),'[]'::jsonb) AS claims
    FROM public.specialist_profiles p LEFT JOIN public.specialist_services ss ON ss.specialist_id=p.id
    WHERE p.id=ANY($1::text[]) GROUP BY p.id`, [[profileKeep, profilePromote]]);
  assert.deepEqual(afterReplay.rows, beforeReplay.rows, 'apply is idempotent on rerun');
  console.log('Legacy skills migration integration: dry-run is read-only; only active selectable services map; one existing or first mapped primary survives; extra claims/configs retire; unknown skills remain reviewable; apply is idempotent.');
} finally {
  await db.query('DELETE FROM public.users WHERE id=ANY($1::text[])', [[userKeep, userPromote]]).catch(() => {});
  await db.query('DELETE FROM public.categories WHERE id=ANY($1::text[])', [[inactiveGroup, group, subcategory, root]]).catch(() => {});
  await db.end();
}
