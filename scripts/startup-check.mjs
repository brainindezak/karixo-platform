#!/usr/bin/env node
// ─── KARIXO STARTUP PROBE (container/platform entrypoint) ───────────────────
// Runs inside the WEB container immediately before Next starts. Its only job is
// to turn "the container is up" into "the container is usable", without ever
// mutating the database and without ever printing a secret.
//
// What it does
//   1. Validates the runtime configuration this container actually needs:
//      DATABASE_URL, the TLS policy, the public origin and the staff pepper.
//      A missing value becomes one JSON line with a stable reason code, so the
//      operator sees `startup_blocked` in the platform log instead of a 500
//      loop twenty minutes later.
//   2. Optionally proves database reachability and the applied schema
//      (KARIXO_STARTUP_DB_CHECK, default on): bounded retries while the
//      database is still starting, an immediate stop when the schema was
//      never migrated (retrying cannot fix that). The payment RLS migration
//      is required on every boot; the transaction-bound RLS identity
//      (DATABASE_RLS_CONTEXT_ENABLED=true, an operator opt-in rollout) is
//      additionally proven only when that rollout is switched on. The runtime
//      role itself must never hold SUPERUSER/BYPASSRLS/REPLICATION or
//      CREATEROLE/CREATEDB — checked on every boot, a hard stop in production.
//   3. Requires the image build identity (KARIXO_RELEASE_SHA, 40-hex, injected
//      by the container from /app/image-release-sha) in production, because the
//      managed-runtime readiness gate cannot pass without it.
//   3. Optionally reports reference-data completeness read-only
//      (KARIXO_STARTUP_REFERENCE_CHECK, default on). A fresh database without
//      categories/cities/roles is *reported*, never silently "fixed" here —
//      the write happens in the deploy command (`npm run db:sync-reference`)
//      where an operator can see it.
//
// What it deliberately does NOT do
//   • No DDL, no seed, no migration. Schema → `npm run migrate`.
//     Reference data → `npm run db:sync-reference`.
//   • No provider calls (SMS, payment, object storage): a slow or blocked
//     egress provider must never take the web tier down.
//   • No dependency on the TypeScript path aliases: this file runs with plain
//     `node` in the production image, so it imports the JavaScript TLS policy
//     (scripts/managed-postgres.mjs) and `pg` only — the same policy the web
//     process uses, because it is literally the same function.
//
// Exit codes: 0 = ready to start · 2 = configuration refused ·
//             3 = database unreachable or schema missing after the budget.

import { setTimeout as delay } from "node:timers/promises";
import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import pg from "pg";
import { runtimePgConfig } from "./managed-postgres.mjs";

const log = (event, extra = {}) => console.log(JSON.stringify({ component: "startup", event, ...extra }));

function fail(reason, detail) {
  console.error(JSON.stringify({ component: "startup", event: "startup_blocked", reason, ...(detail ? { detail } : {}) }));
  process.exit(2);
}

const env = (name) => (typeof process.env[name] === "string" ? process.env[name].trim() : "");

function flag(name, fallback) {
  const value = env(name).toLowerCase();
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value);
}

/**
 * A stable, secret-free label for a failed connection. A driver error carries a
 * short string code (ENOTFOUND, ECONNREFUSED, 28P01); TLS and URL-parser
 * failures carry none, and their message may contain the host, so it is mapped
 * to a fixed label instead of being copied into the platform's log.
 *
 * `detail` on `database_url_rejected` is a CONFIGURATION label: the URL itself
 * was refused before any socket was opened.
 */
const safeCode = (error) => {
  const code = typeof error?.code === "string" ? error.code : "";
  const message = String(error?.message ?? "");
  // Configuration refusal (the URL was rejected before any socket existed).
  if (/must specify|Unsupported or repeated|require sslmode/i.test(message)) return "url_policy_violation";
  if (["ERR_INVALID_URL", "ERR_INVALID_ARG_TYPE", "ERR_INVALID_ARG_VALUE"].includes(code)) return "url_malformed";
  // TLS only after the policy check: an openSSL cipher error message contains
  // "ssl", so matching on the message first would mislabel a URL problem.
  if (/^CERT_|^ERR_TLS_|^ERR_SSL_/.test(code) || /CERTIFICATE_VERIFY/.test(code) || /certificate|self[- ]signed|cert_/i.test(message)) {
    return "tls_verification_failed";
  }
  if (/^[A-Z0-9_]{1,24}$/.test(code)) return code;
  return "connection_failed";
};

/** The public origin must be an absolute HTTPS origin: no credentials, path or query. */
function validateSiteUrl() {
  const raw = env("NEXT_PUBLIC_SITE_URL");
  if (!raw) fail("site_url_missing");
  let url;
  try {
    url = new URL(raw);
  } catch {
    fail("site_url_invalid");
  }
  if (url.protocol !== "https:") fail("site_url_must_use_https");
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    fail("site_url_must_be_bare_origin");
  }
  if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) fail("site_url_must_be_hostname");
  return url.origin;
}

function validateConfig() {
  // The image carries a 40-hex build identity; the managed-runtime readiness
  // gate refuses to serve without it, so fail here with a stable reason code.
  if (env("NODE_ENV") === "production") {
    const sha = env("KARIXO_RELEASE_SHA");
    if (!sha) fail("image_release_sha_missing");
    if (!/^[a-f0-9]{40}$/.test(sha)) fail("image_release_sha_invalid");
  }
  const origin = validateSiteUrl();
  if (!env("DATABASE_URL")) fail("database_url_missing");
  if (env("DATABASE_RLS_CONTEXT_ENABLED") === "true") {
    if (!/^[a-fA-F0-9]{64}$/.test(env("DATABASE_RLS_CONTEXT_SECRET"))) fail("rls_context_secret_invalid");
    if (!flag("KARIXO_STARTUP_DB_CHECK", true)) fail("rls_requires_startup_database_check");
  }

  const production = env("NODE_ENV") === "production";

  // TLS policy. `verify-full` remains the default and the only mode a managed
  // PostgreSQL with a private CA can use. `disable` is an explicit operator
  // opt-in for a private-network PostgreSQL whose server TLS is off (Runflare's
  // internal DB service): runtimePgConfig then requires the URL to agree
  // (sslmode=disable or absent) and the opt-in is logged below. Anything else
  // is refused in production rather than silently downgrading every connection.
  const databaseSslMode = env("DATABASE_SSL").toLowerCase();
  if (production && !["verify-full", "disable"].includes(databaseSslMode)) fail("database_tls_must_be_verify_full");
  if (env("NODE_TLS_REJECT_UNAUTHORIZED") === "0") fail("node_tls_verification_disabled");
  if (production && env("AUTH_PASSWORD_PEPPER").length < 16) fail("staff_pepper_unconfigured");
  if (production && ["true", "1", "yes"].includes(env("NEXT_PUBLIC_USE_MOCK_API").toLowerCase())) {
    fail("mock_api_flag_forbidden_in_production");
  }

  // Fail here rather than inside the first request: the connection string must
  // describe one host, one role and one database.
  try {
    runtimePgConfig(env("DATABASE_URL"));
  } catch (error) {
    fail("database_url_rejected", safeCode(error));
  }
  if (databaseSslMode === "disable") {
    // One fact, no secret and no host: the platform log must show that this
    // deployment explicitly chose the private-network plaintext policy.
    log("database_tls_disabled", { scope: "explicit_private_network_opt_in" });
  }

  return { origin, production };
}

/** Payment RLS migration presence: grants, guards, indexes and table RLS. */
async function verifyPaymentRls(client) {
  const { rows: [paymentRls] } = await client.query(`SELECT
    to_regprocedure('public.karixo_rls_authorize_payment_mutation(text,text,bigint,uuid,text)') IS NOT NULL
    AND to_regprocedure('public.karixo_rls_guard_escrow_write()') IS NOT NULL
    AND to_regprocedure('public.karixo_rls_guard_refund_write()') IS NOT NULL
    AND to_regprocedure('public.karixo_rls_guard_transaction_insert()') IS NOT NULL
    AND to_regclass('public.idx_transactions_escrow_release_unique') IS NOT NULL
    AND to_regclass('public.idx_payments_one_open_per_request') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_class WHERE oid='public.escrows'::regclass AND relrowsecurity)
    AND to_regprocedure('public.karixo_rls_guard_settlement_write()') IS NOT NULL
    AND to_regprocedure('public.karixo_rls_check_settlement_transaction_pair()') IS NOT NULL
    AND to_regprocedure('public.karixo_rls_check_transaction_settlement_pair()') IS NOT NULL
    AND to_regclass('public.idx_settlements_provider_reference_unique') IS NOT NULL
    AND to_regclass('public.idx_settlements_transaction_id_unique') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_class WHERE oid='public.refunds'::regclass AND relrowsecurity)
    AND EXISTS (SELECT 1 FROM pg_class WHERE oid='public.settlements'::regclass AND relrowsecurity)
    AND has_table_privilege(current_user,'public.settlements','SELECT')
    AND has_table_privilege(current_user,'public.settlements','INSERT')
    AND has_column_privilege(current_user,'public.settlements','status','UPDATE')
    AND NOT has_column_privilege(current_user,'public.settlements','amount','UPDATE')
    AND NOT has_column_privilege(current_user,'public.settlements','bank_info','UPDATE')
    AND NOT has_column_privilege(current_user,'public.settlements','transaction_id','UPDATE') AS enabled`);
  if (!paymentRls?.enabled) {
    throw Object.assign(new Error("payment RLS migration is missing"), { code: "KARIXO_PAYMENT_RLS_MIGRATION_MISSING" });
  }
}

/**
 * The runtime connection must never hold privileges that silently moot RLS or
 * let the app escalate: SUPERUSER, BYPASSRLS, REPLICATION, CREATEROLE or
 * CREATEDB. server-rls.sql checks this at provisioning time; this is the
 * second, boot-time barrier — it catches a hand-edited role, a wrong
 * DATABASE_URL pointing at a DBA, or a managed-service default role.
 *
 * In production a privileged role is a hard stop. Elsewhere it is a loud
 * warning so local development against a stock superuser keeps working.
 * KARIXO_STARTUP_ROLE_CHECK=0 skips the probe (never allowed in production).
 */
async function verifyRuntimeRole(client, production) {
  const { rows: [role] } = await client.query(
    `SELECT rolsuper, rolbypassrls, rolreplication, rolcreaterole, rolcreatedb
       FROM pg_roles WHERE rolname = current_user`);
  const privileged = Boolean(role) && (role.rolsuper === true || role.rolbypassrls === true ||
    role.rolreplication === true || role.rolcreaterole === true || role.rolcreatedb === true);
  if (!privileged) return { ok: true, role: null };
  return { ok: false, role };
}

/** Transactional RLS identity: only when DATABASE_RLS_CONTEXT_ENABLED=true. */
async function verifyRlsIdentity(client) {
  const { rows: [ready] } = await client.query(`SELECT public.karixo_rls_context_ready() AS ready,
    has_function_privilege(current_user,'public.karixo_rls_set_user_identity(text,bigint,uuid,bigint,text)','EXECUTE') AS can_set,
    has_function_privilege(current_user,'public.karixo_rls_user_id()','EXECUTE') AS can_read_subject`);
  if (!ready?.ready) throw Object.assign(new Error("not ready"), { code: "KARIXO_RLS_KEY_MISSING" });
  if (!ready.can_set || !ready.can_read_subject) throw Object.assign(new Error("privileges"), { code: "KARIXO_RLS_PRIVILEGES" });

  await client.query("BEGIN");
  try {
    const { rows: [{ xid }] } = await client.query("SELECT txid_current()::text AS xid");
    const subject = "karixo_startup_probe";
    const issuedAt = Math.floor(Date.now() / 1000);
    const nonce = randomUUID();
    const signedPayload = `${subject}|${issuedAt}|${nonce}|${xid}`;
    const signature = createHmac("sha256", Buffer.from(env("DATABASE_RLS_CONTEXT_SECRET"), "hex"))
      .update(signedPayload, "utf8").digest("hex");
    await client.query("SELECT public.karixo_rls_set_user_identity($1,$2,$3::uuid,$4::bigint,$5)",
      [subject, issuedAt, nonce, xid, signature]);
    const { rows: [{ matches }] } = await client.query("SELECT public.karixo_rls_user_id() = $1 AS matches", [subject]);
    if (matches !== true) throw Object.assign(new Error("signature mismatch"), { code: "KARIXO_RLS_KEY_MISMATCH" });
  } catch (error) {
    if (error?.code === "42501") throw Object.assign(new Error("signature mismatch"), { code: "KARIXO_RLS_KEY_MISMATCH" });
    throw error;
  } finally {
    await client.query("ROLLBACK").catch(() => {});
  }
}

/** Readiness: connect, prove base schema, and validate configured RLS key when enabled. */
async function probeDatabase() {
  const config = runtimePgConfig(env("DATABASE_URL"));
  const budget = Number(env("KARIXO_STARTUP_DB_BUDGET_MS")) || 90_000;
  const deadline = Date.now() + (Number.isFinite(budget) && budget > 0 ? budget : 90_000);
  let attempts = 0;

  for (;;) {
    attempts += 1;
    const client = new pg.Client({ ...config, query_timeout: 5_000, statement_timeout: 5_000 });
    try {
      await client.connect();
      await client.query(`
        SELECT 1
          FROM public.users, public.categories, public.services,
               public.system_settings, public.roles
         LIMIT 0
      `);
      const production = env("NODE_ENV") === "production";
      if (env("KARIXO_STARTUP_ROLE_CHECK") === "0") {
        if (production) {
          throw Object.assign(new Error("role check disabled in production"), { code: "KARIXO_RUNTIME_ROLE_CHECK_DISABLED" });
        }
        log("runtime_role_check_skipped");
      } else {
        const role = await verifyRuntimeRole(client, production);
        if (!role.ok && production) {
          throw Object.assign(new Error("runtime role holds privileges that bypass RLS"), { code: "KARIXO_RUNTIME_ROLE_PRIVILEGED" });
        }
        if (!role.ok) {
          log("runtime_role_privileged_nonprod", { hint: "runtime role must be NOSUPERUSER NOBYPASSRLS in any deployed environment" });
        }
      }
      await verifyPaymentRls(client);
      if (env("DATABASE_RLS_CONTEXT_ENABLED") === "true") {
        await verifyRlsIdentity(client);
      } else {
        log("rls_context_not_enabled");
      }
      await client.end().catch(() => {});
      return { ok: true, attempts };
    } catch (error) {
      await client.end().catch(() => {});
      // Our own fail-closed guard errors carry a long stable code that
      // safeCode() cannot pass through (it caps driver codes at 24 chars) —
      // and retrying can never fix them. Resolve them before safeCode().
      const rawCode = typeof error?.code === "string" ? error.code : "";
      const failClosedReasons = {
        KARIXO_PAYMENT_RLS_MIGRATION_MISSING: "payment_rls_migration_missing",
        KARIXO_RLS_KEY_MISSING: "rls_context_key_not_provisioned",
        KARIXO_RLS_PRIVILEGES: "rls_context_runtime_privileges_invalid",
        KARIXO_RLS_KEY_MISMATCH: "rls_context_key_mismatch",
        KARIXO_RUNTIME_ROLE_PRIVILEGED: "runtime_role_privileged",
        KARIXO_RUNTIME_ROLE_CHECK_DISABLED: "runtime_role_check_disabled_in_production",
      };
      if (Object.prototype.hasOwnProperty.call(failClosedReasons, rawCode)) {
        return { ok: false, attempts, code: rawCode, reason: failClosedReasons[rawCode] };
      }
      const code = safeCode(error);
      if (env("DATABASE_RLS_CONTEXT_ENABLED") === "true" && code === "42883") {
        return { ok: false, attempts, code, reason: "rls_context_migration_missing" };
      }
      // 42P01 (undefined_table) = reachable but never migrated. Retrying cannot
      // fix that, so report the real cause instead of burning the budget.
      if (code === "42P01") return { ok: false, attempts, code, reason: "schema_not_migrated" };
      if (Date.now() >= deadline) return { ok: false, attempts, code, reason: "database_unreachable" };
      await delay(Math.min(1_000 * attempts, 5_000));
    }
  }
}

async function reportReferenceData() {
  const config = runtimePgConfig(env("DATABASE_URL"));
  const client = new pg.Client({ ...config, query_timeout: 5_000, statement_timeout: 5_000 });
  try {
    await client.connect();
    const { rows } = await client.query(`
      SELECT
        (SELECT count(*) FROM public.categories)::int AS categories,
        (SELECT count(*) FROM public.services)::int AS services,
        (SELECT count(*) FROM public.provinces)::int AS provinces,
        (SELECT count(*) FROM public.roles)::int AS roles
    `);
    const row = rows[0] ?? {};
    const incomplete = ["categories", "services", "provinces", "roles"].filter((key) => Number(row[key]) === 0);
    return { ...row, incomplete };
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  const config = validateConfig();
  log("config_ok", { origin: config.origin, release: env("KARIXO_RELEASE_SHA") || null });

  if (!flag("KARIXO_STARTUP_DB_CHECK", true)) {
    log("database_check_skipped");
    return;
  }

  const database = await probeDatabase();
  if (!database.ok) {
    console.error(JSON.stringify({
      component: "startup",
      event: "startup_blocked",
      reason: database.reason,
      code: database.code,
      attempts: database.attempts,
    }));
    process.exit(3);
  }
  log("database_ready", { attempts: database.attempts });

  if (!flag("KARIXO_STARTUP_REFERENCE_CHECK", true)) return;

  try {
    const reference = await reportReferenceData();
    log("reference_data", reference);
    if (reference.incomplete.length > 0) {
      // Not fatal: the site serves, the catalog is empty until the deploy step
      // runs. Say exactly what to run, once, in the platform log.
      console.error(JSON.stringify({
        component: "startup",
        event: "reference_data_incomplete",
        missing: reference.incomplete,
        remedy: "run `npm run db:sync-reference` against this database",
      }));
    }
  } catch (error) {
    log("reference_check_failed", { code: safeCode(error) });
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ component: "startup", event: "startup_failed", code: safeCode(error) }));
  process.exit(1);
});
