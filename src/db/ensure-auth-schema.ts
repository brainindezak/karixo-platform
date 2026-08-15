// ─── KARIXO AUTH SCHEMA SELF-HEAL ──────────────────────────────────────────
// Production incident (Aug 2026): the production database was migrated on
// Aug 11 with migrations 0000..0011 only. Migrations 0012+ (terms columns on
// users) were added to the repo later, and the Netlify build never ran them.
// Result: every `select().from(users)` referenced `accepted_terms` etc. and
// threw `column does not exist` → HTTP 500 on /api/auth/otp/request BEFORE
// the SMS provider was ever called.
//
// This module makes the auth path drift-proof: before touching the users
// table, it applies the exact, idempotent DDL of migration
// 0012_terms_acceptance (ADD COLUMN IF NOT EXISTS — a no-op when the column
// already exists). It runs at most once per server instance and NEVER throws:
// if self-heal fails, the original query error surfaces as before.
//
// The full migration set is applied at deploy time by scripts/migrate.mjs
// (see netlify.toml); this is the runtime belt-and-suspenders for auth.

import { sql } from "drizzle-orm";
import { db } from "@/db";

let ensured: Promise<void> | null = null;

async function applyAuthColumns(): Promise<void> {
  await db.execute(
    sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "accepted_terms" boolean DEFAULT false NOT NULL`
  );
  await db.execute(
    sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "terms_version" varchar(20)`
  );
  await db.execute(
    sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "terms_accepted_at" timestamp with time zone`
  );
}

/**
 * Ensures the users table has the columns the auth flow reads/writes.
 * Cached per instance; retried on the next request if it ever fails.
 * Never throws.
 */
export async function ensureAuthSchema(): Promise<void> {
  if (!ensured) {
    ensured = applyAuthColumns().catch((err) => {
      // Allow a retry on the next request instead of caching the failure.
      ensured = null;
      console.error(
        "[auth-schema] self-heal failed:",
        err instanceof Error ? err.message : err
      );
    });
  }
  await ensured;
}
