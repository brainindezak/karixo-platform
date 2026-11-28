#!/usr/bin/env node
// Explicit operator action: provision/rotate the RLS HMAC key without putting
// it in SQL history, argv, logs, or the runtime database role.
import crypto from 'node:crypto';
import pg from 'pg';
import { managedPgConfig } from './managed-postgres.mjs';

const secretHex = process.env.DATABASE_RLS_CONTEXT_SECRET;
const migrationUrl = process.env.MIGRATION_DATABASE_URL;
const runtimeUrl = process.env.DATABASE_URL;
if (process.env.RLS_KEY_PROVISION_CONFIRM !== 'YES' || !migrationUrl || !runtimeUrl || !/^[a-fA-F0-9]{64}$/.test(secretHex || '')) {
  console.error('Refused: require MIGRATION_DATABASE_URL, DATABASE_URL, a 256-bit DATABASE_RLS_CONTEXT_SECRET, and RLS_KEY_PROVISION_CONFIRM=YES');
  process.exit(2);
}
if (process.env.DATABASE_SSL !== 'verify-full' || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
  console.error('Refused: key provisioning requires DATABASE_SSL=verify-full and normal CA/certificate verification');
  process.exit(2);
}

function target(raw) {
  const parsed = new URL(raw);
  return { host: parsed.hostname.toLowerCase(), port: Number(parsed.port || 5432), database: decodeURIComponent(parsed.pathname.slice(1)), user: decodeURIComponent(parsed.username) };
}
let adminTarget;
let runtimeTarget;
let config;
try {
  adminTarget = target(migrationUrl);
  runtimeTarget = target(runtimeUrl);
  config = managedPgConfig(migrationUrl);
  managedPgConfig(runtimeUrl); // validate the runtime DSN/TLS contract as well
} catch {
  console.error('Refused: invalid managed PostgreSQL configuration');
  process.exit(2);
}
if (adminTarget.user !== 'karixo_migrator' || runtimeTarget.user !== 'karixo_runtime' ||
    adminTarget.host !== runtimeTarget.host || adminTarget.port !== runtimeTarget.port || adminTarget.database !== runtimeTarget.database) {
  console.error('Refused: migration/runtime DSNs must target the same database with distinct karixo_migrator and karixo_runtime roles');
  process.exit(2);
}

const client = new pg.Client(config);
try {
  await client.connect();
  await client.query('BEGIN');
  const { rows: [identity] } = await client.query(`
    SELECT r.rolsuper, r.rolbypassrls,
      n.nspowner = r.oid AS owns_private_schema,
      c.relowner = r.oid AS owns_key_table,
      has_table_privilege('karixo_runtime','karixo_private.rls_signing_key','SELECT') AS runtime_can_read,
      has_table_privilege('karixo_runtime','karixo_private.rls_signing_key','UPDATE') AS runtime_can_update,
      has_function_privilege('karixo_runtime','public.karixo_rls_set_user_identity(text,bigint,uuid,bigint,text)','EXECUTE') AS runtime_can_set,
      has_function_privilege('karixo_runtime','public.karixo_rls_user_id()','EXECUTE') AS runtime_can_read_scoped_subject
    FROM pg_catalog.pg_roles r
    JOIN pg_catalog.pg_namespace n ON n.nspname='karixo_private'
    JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relname='rls_signing_key'
    WHERE r.rolname=current_user`);
  if (!identity || identity.rolsuper || identity.rolbypassrls || !identity.owns_private_schema || !identity.owns_key_table ||
      identity.runtime_can_read || identity.runtime_can_update || !identity.runtime_can_set || !identity.runtime_can_read_scoped_subject) {
    throw new Error('PROVISIONING_ROLE_OR_GRANT_CONTRACT_FAILED');
  }
  const { rows: [existing] } = await client.query('SELECT secret FROM karixo_private.rls_signing_key WHERE singleton=true FOR UPDATE');
  const newKey = Buffer.from(secretHex, 'hex');
  if (existing && !crypto.timingSafeEqual(existing.secret, newKey)) {
    if (process.env.RLS_KEY_ROTATION_CONFIRM !== 'YES' || process.env.RLS_KEY_ROTATION_WINDOW_APPROVED !== 'YES') {
      throw new Error('KEY_ROTATION_REQUIRES_SEPARATE_APPROVAL_AND_QUIET_WINDOW');
    }
  }
  await client.query(`INSERT INTO karixo_private.rls_signing_key(singleton,secret,updated_at)
    VALUES(true,$1,clock_timestamp()) ON CONFLICT(singleton) DO UPDATE
      SET secret=excluded.secret,updated_at=excluded.updated_at`, [newKey]);
  const { rows: [check] } = await client.query(`SELECT octet_length(secret)=32 AS valid,
    has_table_privilege('karixo_runtime','karixo_private.rls_signing_key','SELECT')=false AS hidden
    FROM karixo_private.rls_signing_key WHERE singleton=true`);
  if (!check?.valid || !check?.hidden) throw new Error('KEY_PROVISIONING_POSTCONDITION_FAILED');
  await client.query('COMMIT');
  console.log('RLS context key provisioned; value and target credentials were not logged.');
} catch {
  await client.query('ROLLBACK').catch(() => {});
  console.error('RLS context key provisioning refused or failed; sensitive database details are intentionally suppressed.');
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
