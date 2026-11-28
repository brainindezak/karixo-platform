# Transaction-bound PostgreSQL identity — implementation status

## Implemented slices (migrations 0063–0066)

- The web/runtime role cannot read or change the HMAC key in `karixo_private.rls_signing_key`; the migration role owns it in a schema inaccessible to `PUBLIC` and `karixo_runtime`. Migration 0064 adds the narrowly scoped session bootstrap that validates a server-held token hash before returning a usable account.
- The application signs a verified user subject with a 256-bit key. PostgreSQL checks the HMAC, timestamp, nonce shape, and active transaction ID; `karixo_rls_user_id()` rechecks the proof on access. A copied custom GUC, stale signature, wrong transaction ID, or pooled connection reuse does not establish identity.
- Migration 0065 replaces broad runtime chat access with participant/owner RLS for conversations, messages, message receipts, staff chat-security reads, and the chat personal-state/upload-reservation tables. The chat API wraps verified callers in an explicit async identity scope; message insert and its inbox notification commit in the same transaction.
- Migration 0066 scopes `notifications` reads to the recipient, permits only read-state updates, and leaves Realtime's `authenticated` role with a JWT-subject recipient read policy. Arbitrary runtime INSERT is removed: the application calls a transaction-bound, signed `SECURITY DEFINER` creation function with an explicit business-operation label. Staff notifications are limited to the active staff member's matching role channel (or `super_admin`) for read/acknowledge. Runtime and backend roles cannot directly delete user notifications.
- Notification retention uses a bounded `SECURITY DEFINER` prune function (`1..10,000`, read-only rows older than 90 days, `FOR UPDATE SKIP LOCKED`). The worker has no notification-row SELECT/DELETE grants; cleanup calls the single operation. Chat message retries keep a single inbox item through the message's client idempotency key.
- Notification user and staff API handlers establish the verified caller's identity scope. Creation callers carry a server-derived actor and a closed operation union; scheduled automatic ticket routing is the only explicitly allowed no-user ticket-routing operation.

## Scope and rollout — not production-ready

These migrations narrow several real runtime access paths; they do **not** enable RLS across the whole application. The shared runtime credential still has broad cross-user access to most application tables, and independently created pools/workers/auth callbacks are not globally converted to per-user transactions. This work has not been applied to any Runflare or production database, and the key has not been provisioned in a target. Do not claim a production rollout or tenant isolation for the rest of the database.

This is a deliberate boundary: each additional table requires its own ownership predicate, DML grant review, and tests for every writer/reader/worker. Do not add a broad `USING (true)` policy or a runtime bypass to get through a failed request.

## Database access-path inventory

- **Web API/service layer:** `src/db/index.ts` is the shared Drizzle/`pg.Pool` path. Identity is installed only after server-side session validation; `withChatCaller` and the notification staff handlers explicitly carry that identity through route work. `createNotification` starts its own identity-bound transaction, except chat, which supplies the transaction to keep message+notification atomic.
- **Notification delivery:** `notificationService` dispatches to the in-app/SMS/email channels. Only the in-app channel persists a row; SMS/email explicitly report `provider_unconfigured` when no provider is configured and do not claim delivery. All `createNotification`/`send` call sites have an explicit operation and actor, except the documented automatic ticket-routing operation.
- **Realtime:** `src/core/services/wsService.ts` subscribes to notification INSERTs. PostgreSQL's `authenticated` policy binds reads to `request.jwt.claims.sub`; the local PostgreSQL integration test checks that a second subject cannot see the row.
- **Retention:** `src/services/maintenance/cleanup-service.ts` calls the narrow pruning function; `src/services/maintenance/scheduler-run.ts` supplies bounded job batches. `deploy/gerdoo/worker-grants.sql` now grants function execution rather than row visibility/deletion.
- **Backend capability group:** `deploy/gerdoo/server-rls.sql` removes the former broad notification policy and grants owner-bound notification and staff-role reads/acknowledgements, conditional on the 0066 functions existing.
- **Other workers and pools:** release, identity, KIV, startup, migration, backup, provider callback and maintenance connections have distinct contracts. Only notification retention is covered by the new worker function; no broad identity or worker bypass was added.

Migration 0062 originally grants DML on an allowlist of 89 application tables. The chat and notification migrations revoke/restrict access on their reviewed table families; the remaining allowlisted tables are **not** thereby tenant-isolated. The AST route authorization census is not an RLS-coverage census.

## Required follow-up before production enablement

1. Provision `DATABASE_RLS_CONTEXT_SECRET` only via the approved secret-manager/operator flow and `scripts/provision-rls-context-key.mjs`, using separate verified-TLS `MIGRATION_DATABASE_URL` (`karixo_migrator`) and `DATABASE_URL` (`karixo_runtime`). The provisioning script has not been run against a target. Never put the key in SQL history, CLI arguments, logs, or application responses.
2. Before deploying migrations 0065–0066, rehearse migration ordering and grants against a restored target copy, confirm the Runflare role configuration, Realtime/JWT claim behavior, and worker function grant order. Apply `deploy/gerdoo/server-rls.sql` and `worker-grants.sql` only after the relevant migrations and only through the approved operator process.
3. Convert and review other route/service, callback, scheduled, identity-worker, release-worker, seed/sync, recovery and admin paths table-by-table. Bind user-owned jobs to immutable authenticated enqueue identities; system work needs a dedicated narrow operation, not an ambient user or generic worker identity.
4. Define and test owner/participant/role/financial predicates and column grants for each remaining table family. Consider `FORCE ROW LEVEL SECURITY` only where table-owner behavior, views, triggers, and `SECURITY DEFINER` functions have been reviewed.
5. Add coverage to disposable PostgreSQL tests for each newly protected family: cross-user reads/writes, missing/forged/stale/replayed identity, transaction rollback, pool reuse, concurrent access, callback/service paths, staff scopes, delivery retries, and worker retries. Maintain an explicit table-coverage manifest.
6. Shadow/canary on an approved restored copy, audit denied queries and plans, verify backup/restore and rollback, then schedule a separately approved gradual rollout. Local tests do not prove provider behavior or production readiness.

## Current proof

`bash scripts/tests/run-local-acceptance.sh node_modules/@embedded-postgres/linux-x64/native/bin rls` provisions an isolated socket-only PostgreSQL cluster and applies the migrations. It exercises actual chat API insert/retry, recipient-bound notification read/update, JWT-scoped Realtime reads, staff role channels, notification column/table grants, concurrent bounded worker cleanup, retention cutoff, unread preservation, and transaction-bound identity/pool-reuse properties. Latest local result: **2/2 PostgreSQL integration suites passed**. The separate `candidate` acceptance run also passed **76/76 suites**. No user/Runflare database was contacted.
