# Karixo Platform — Production Excellence Report

Date: 2026-08-24 · Branch: `arena/01a033d7-karixo-platform` (from `main` @ `8fd6315`)

Every claim in this report was verified against the **current source code** and,
where behavioral, against a **live PostgreSQL 18 instance** and a **running
Next.js server** (real HTTP requests). Nothing was accepted on the word of a
previous report.

---

## A. Executive summary

The codebase arrived in substantially better shape than its pile of legacy
audit reports suggests: authorization is centrally enforced, payments have a
real state machine with `FOR UPDATE` locking and idempotency keys, sessions
are hash-stored HttpOnly cookies, and security headers/CSP are strong.

The audit nevertheless found and **fixed** several genuine production
blockers:

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | **P0** | OTP stored in **plaintext** in two places (`otp_challenges.code`, legacy `users.otpCode`); the legacy path bypassed attempt limits, expiry-consumption and one-time use | **FIXED** |
| 2 | **P0** | OTP verification not concurrency-safe (read-then-write attempts counter; non-atomic consumption → replay window) | **FIXED** |
| 3 | **P0** | Verification/KYC documents uploaded **publicly** with predictable keys (`Date.now()_userIdSuffix`) | **FIXED** |
| 4 | **P1** | Account deletion not transactional (partial deletion possible: anonymized user with live sessions) | **FIXED** |
| 5 | **P1** | Suspended/deleted users could keep authenticating (no `isActive` check in `validateSession`; none in OTP request/verify) | **FIXED** |
| 6 | **P1** | Migration runner blanket-ignored pg error `23505` (unique violations) — could mark a partially-applied migration as complete | **FIXED** |
| 7 | **P1** | Client-spoofable `X-Forwarded-For[0]` used for rate-limit keys and audit IPs | **FIXED** |
| 8 | **P1** | OTP request performed account-existence lookup **before** rate limiting → unthrottled account enumeration | **FIXED** |
| 9 | **P2** | `NEXT_PUBLIC_USE_MOCK_API=true` alone enabled OTP-less super-admin dev-login in production builds; raw session token echoed in its response body | **FIXED** |
| 10 | **P2** | Webhook secret compared with `!==` (timing side-channel) | **FIXED** |
| 11 | **P2** | Price estimator fabricated "recorded transactions / geographic indices / 0.88 confidence" for a static heuristic | **FIXED** |
| 12 | **P2** | 13 jsx-a11y lint **errors** (lint gate was failing) in profile-deletion dialog and ReportDialog | **FIXED** |
| 13 | **P2** | Page titles doubled the brand (`X | کاریکسو | کاریکسو`) via template collision | **FIXED** |
| 14 | **P3** | 2 baseline test-suite failures (registration flow, schema-health FK indexes) | **FIXED** |

Final state: **typecheck ✓ · lint ✓ (0 errors) · 24/24 test suites ✓ ·
production build ✓ · fresh-DB migration ✓ · repeated migration ✓ ·
fresh-DB runtime self-heal ✓** — all actually executed, results below.

---

## B–F. Auth / OTP / Authorization

### OTP (§5.1) — rebuilt around `otp_challenges` as the single authority
- **Hashed at rest**: `code` now stores an HMAC-SHA256 digest keyed with
  `OTP_HMAC_SECRET` (SHA-256 fallback when unset; documented in
  `.env.example`). Digest binds `phone:purpose:code`, so a code issued for
  one phone/purpose can never validate for another. Comparison is
  `timingSafeEqual`.
- **Atomic attempt accounting**: a conditional
  `UPDATE … SET attempts = attempts + 1 WHERE consumed_at IS NULL AND
  attempts < max_attempts AND (not locked)` claims each attempt slot;
  concurrent wrong guesses cannot exceed the budget.
- **Atomic one-time consumption**: the winning verification is the single
  UPDATE that flips `consumed_at` from `NULL`. Under an 8-way concurrent
  race, **exactly one** verification succeeds (tested against real Postgres).
- **Legacy plaintext path removed**: `users.otpCode` is no longer written or
  consulted for verification; migration 0024 clears residue. The dev-only
  fixed OTP (603770) path survives but is hard-gated server-side
  (DEV_TOOLS + phone allowlist; always fails in production).
- **Enumeration**: rate limiting now runs *before* the user-existence check.
- **SMS-send failure**: challenge is invalidated so an unsent code is never
  verifiable.
- New suite `otp-security.test.ts` — **13 checks** incl. replay, concurrency,
  attempt-budget-under-storm, cross-phone/purpose, expiry, invalidation.

### Sessions / Authentication (§5.6)
- `validateSession` now joins `users` in one query and **rejects
  `isActive=false`** — a suspended or deleted account cannot use a surviving
  session row. (Also removes 2 extra queries per request.)
- OTP request **and** verify both reject deactivated accounts
  (`ACCOUNT_DISABLED`, verified live: deleted user → 403).
- Verified end-to-end over HTTP: register → session cookie → session read →
  OTP replay rejected → delete account → session 401 → login blocked.
- Authorization-header fallback retained deliberately (legacy tokens only
  validate against hashed session rows); documented in code.

### Authorization (§5.7)
Spot-audited every sensitive route family (payments, refunds, offers,
bookings, chat, finance, admin, agent logs, exports, auto-release): all
resolve the caller from the DB session, derive amounts/ownership server-side,
and enforce RBAC via `requireStaffAccess`. **No IDOR found** (existing code
was already correct here — left alone per the preservation mandate).

---

## G–H. Database & migrations (§5.2, §7)

- **Migration runner tolerance narrowed**: an error is skipped only when the
  pg code is an "already exists" class **and** the statement is the matching
  creation class (`42P07`+CREATE TABLE/INDEX, `42701`+ADD COLUMN,
  `42710`+CREATE TYPE/EXTENSION/ALTER). **`23505` now always fails the
  migration** — a unique violation during `CREATE UNIQUE INDEX` means real
  duplicate data, not idempotency. (All seed INSERTs in migrations already
  use `ON CONFLICT DO NOTHING`, verified.)
- Migration tracking still occurs only after full success; verified:
  fresh DB → 25 migrations apply cleanly; second run → "nothing to apply".
- **Migration 0024** (new): widens `otp_challenges.code` for digests,
  consumes plaintext residue, clears `users.otp_code`, adds the two missing
  FK indexes (`reports.reviewed_by`, `account_deletions.processed_by`) that
  the schema-health suite flagged. Bootstrap marker added to `migrate.mjs`.
- Runtime auth self-heal now also creates/upgrades `otp_challenges`
  (verified against a fresh empty database).
- Schema-health suite: FK-index coverage, schema↔DB index agreement, hot-path
  indexes — **all green**.

## I. Storage / privacy (§5.3, §29)

- **KYC/verification files are now private**: uploads to the `documents`
  bucket use `public: false`; all other buckets stay public by design.
- **Object keys are 128-bit random** (`crypto.randomBytes(16)`), replacing
  `Date.now()_userIdSuffix`.
- New broker `GET /api/files/private?key=…`: session required → strict key
  shape validation (anti-traversal) → documents-bucket-only → ownership via
  `verification_documents ⋈ specialist_profiles` **or** staff
  `admin.specialists.verify` permission → redirect to **5-minute signed
  URL**, `Cache-Control: no-store`. Verified live: anonymous → 401,
  non-owner → 403.
- Document submission endpoints now reject any `fileUrl` not produced by our
  own pipeline (blocks `javascript:`/`data:` injection); dead duplicate-check
  code replaced with a real 409 on duplicate pending documents.
- Upload validation (already present, verified): magic-byte sniffing, SVG
  rejected, extension/size limits, folder whitelist, rate limit.
- New suite `storage-privacy.test.ts` — **18 checks**.

## J. Payments (§6) — VERIFIED (no changes needed except below)

Existing architecture is genuinely production-shaped: `FOR UPDATE` row locks,
idempotency keys, state-machine transitions, amount+currency verification on
both verify and webhook paths, fail-closed mock providers in production,
ledger + financial audit writes. Changes made:
- Webhook secret comparison → `crypto.timingSafeEqual`.
- Everything else **VERIFIED** as-is. Real gateway remains
  **REQUIRES EXTERNAL PROVIDER** (Zarinpal/Zibal providers are ready; the
  webhook fail-closes in production without `PAYMENT_WEBHOOK_SECRET`).

## K. SMS — PRESERVED

Melipayamak integration untouched functionally: 5s timeout, 2 retries,
error normalization, no OTP values in logs (verified by grep and by the
api-authorization suite's echo-regex check). Comment referencing the old
plaintext storage updated.

## L. Chat/AI (§30, §37)

- Provider seams exist (`aiService`, agent core); public agent endpoints are
  rate limited; no fake providers pretend to be live.
- **Fixed honesty violation**: price estimation no longer claims transaction
  history/geographic intelligence/0.88 model confidence — it now labels
  itself a heuristic category band (confidence 0.5) and remains the single
  seam for a future real model.

## M–N. API & performance

- Rate limiting: new **provider abstraction**
  (`RATE_LIMIT_PROVIDER=memory|upstash`) with an Upstash Redis REST
  implementation (atomic INCR+PEXPIRE, 2s timeout, fails open to
  per-instance limiting so a limiter outage can't kill auth). OTP budgets
  routed through it; `enforceSharedRateLimit()` available for the rest.
- **Spoof-resistant IP extraction**: prefers Netlify's
  `x-nf-client-connection-ip`, else the *last* XFF hop (platform-appended)
  instead of the first (client-prependable). All audit/limiter call sites
  now share the one helper.
- `getUserNotifications` bounded to 100 rows (was unbounded).
- New user IDs gained random entropy (`usr_<ts>_<hex>` — millisecond
  collisions across serverless instances).
- 429 responses now carry `Retry-After`.
- API cache headers (`no-store, private` + `Vary: Cookie`) — already correct,
  VERIFIED.

## O–T. Frontend / UX / a11y / RTL / SEO / PWA

- **Lint is now a passing gate**: fixed all 13 jsx-a11y errors — deletion
  dialog and ReportDialog got `role="dialog"`/`aria-modal`, keyboard-reachable
  backdrop close buttons, and label/control associations; ReportDialog's
  trigger wrapper is now a real `<button>`.
- **SEO**: removed the doubled brand suffix from 15 pages' titles (root
  template already appends `| کاریکسو`). robots.ts, sitemap, per-section
  `noindex` on all private areas, JSON-LD, OG images — VERIFIED correct.
- RTL/Persian, reduced-motion CSS, skeleton/empty-state coverage (32 pages
  use `EmptyState`), manifest/PWA icons — VERIFIED, no regressions
  introduced; mobile-landing-geometry suite still green.
- Preserved: page hierarchy, navigation, brand, business flows — zero
  feature/page removals.

## U. CI/CD

`ci/github-actions-ci.yml` is complete (typecheck+lint+build; tests against
postgres:16 with migrations). **Activation attempted and rejected by
GitHub** — the automation account lacks the `workflows` permission (push
refused), exactly as `ci/README.md` documents. Activation remains the
documented one-command human step. **INTENTIONALLY DEFERRED (blocked by
repository permissions).**

## V. Dependencies

`npm audit --omit=dev`: **0 vulnerabilities**. Dev-only: 4 moderate
(esbuild via drizzle-kit's dev server — not in the production bundle; the
fix is a breaking drizzle-kit downgrade, not justified). No unused/duplicate
production deps found.

## W–Z. Testing & validation actually executed

| Command | Result |
|---|---|
| `npm ci` | ✓ |
| `npm run typecheck` | ✓ 0 errors |
| `npm run lint` | ✓ 0 errors (was 13 errors at baseline) |
| `npm test` (24 suites, real Postgres 18) | ✓ 24/24 (baseline: 20/22) |
| `npm run build` | ✓ |
| Fresh-DB migration + rerun | ✓ deterministic, idempotent |
| Fresh-DB runtime self-heal + OTP round-trip | ✓ |
| Live HTTP: register/login/replay/upload/private-file/delete/blocked-login | ✓ all correct |

New suites: `otp-security.test.ts` (13), `storage-privacy.test.ts` (18).
Updated: `registration-flow` (hash-aware, current terms version, +1 check),
`api-authorization` (new guard names).

### Files changed (47 files, +1,120/−300 lines)
Security-focused, no rewrites: OTP service+routes, session manager, account
deletion, upload + new private broker, verification endpoints, rate-limit
store (new), IP extraction, webhook, dev-login, aiService, migrate.mjs,
migration 0024 (new), ensure-auth-schema, 15 metadata titles, 2 dialog
components, tests, `.env.example`.

### Commits (all on `arena/01a033d7-karixo-platform`)
1. `security(otp)` — hashing, atomicity, legacy-path removal, migration 0024
2. `fix(deletion+session+a11y)` — transactional deletion, isActive gate, dialogs
3. `security(storage)` — private KYC, random keys, signed-URL broker
4. `feat(rate-limit)` — distributed-ready store + Upstash provider
5. `security` — timing-safe webhook compare, dev-login production gate
6. `fix` — honest pricing, bounded notifications, collision-proof ids
7. `security(net)` — spoof-resistant IP extraction
8. `seo` — title de-duplication
9. `fix(self-heal)` — otp_challenges in runtime bootstrap

## AA. Remaining limitations (explicit)

- **In-memory rate limiting by default** — per-instance only until
  `RATE_LIMIT_PROVIDER=upstash` is configured (abstraction + provider ready).
- **`OTP_HMAC_SECRET` should be set in production** (falls back to SHA-256;
  still never plaintext).
- **CSP keeps `unsafe-inline`** for scripts/styles — required by the
  framework bootstrap + Tailwind; a nonce would force every route dynamic.
  Documented tradeoff, unchanged.
- **CI file cannot be activated by automation** (GitHub `workflows`
  permission) — human must run the 3 commands in `ci/README.md`.
- **Legacy audit-report .md files at repo root** were left untouched (they
  are documentation; removal is a product owner's call).
- The final commit (`fix(self-heal)`) is committed locally; the **push
  failed because the sandbox GitHub token expired** mid-session. The GitHub
  connection needs to be reconnected in Arena, then
  `git push origin arena/01a033d7-karixo-platform`.

## AB. External integrations still required

| Integration | State | What's ready |
|---|---|---|
| SMS (Melipayamak) | **CONNECTED — preserved** | timeout/retry/no-OTP-logging verified |
| Payment gateway | not connected | Zarinpal/Zibal providers, webhook fail-closed, state machine, ledger |
| AI/chat provider | not connected | provider seams, rate limits, honest heuristic fallbacks |
| Storage (Supabase) | env-driven | 4-bucket model; `documents` bucket must be created **private** |
| Shared rate limit (Upstash) | optional | `RATE_LIMIT_PROVIDER=upstash` + 2 env vars |
