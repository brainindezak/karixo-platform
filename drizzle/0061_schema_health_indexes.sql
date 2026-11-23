-- KARIXO Migration 0061: index coverage declared in src/db/schema.ts but
-- missing from the migrated schema (fresh deploys).
--
-- schema.ts declares idx_settlements_approved_by, idx_slot_reservations_specialist_id
-- and idx_bookings_user_id, but no active migration created them, so a fresh
-- database fails the schema-health check (and the scan-risk FK coverage check)
-- on those columns. The candidate-only 0043 file in drizzle/pending/ attempted
-- the same repair but is not runnable under the project's migration conventions
-- (CONCURRENTLY cannot run inside a drizzle/transaction-scoped migration, and it
-- redundantly recreates agent_audit_logs, which is provisioned by
-- ensure-auth-schema.ts at runtime).
--
-- This migration is additive and idempotent. ADD-ONLY: it never drops,
-- renames or alters existing objects, and it does not touch the candidate
-- pending/ files, which remain the project's out-of-band review surface.

CREATE INDEX IF NOT EXISTS "idx_settlements_approved_by" ON "settlements" USING btree ("approved_by");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_slot_reservations_specialist_id" ON "slot_reservations" USING btree ("specialist_id");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_bookings_user_id" ON "bookings" USING btree ("user_id");
