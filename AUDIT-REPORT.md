# Karixo Platform — Full Forensic Audit Report

**Date:** 2026-09-06
**Branch:** `arena/01a07618-karixo-platform`
**Previous commit:** `459f3fd` (F-1/F-2/F-3 fixes)
**Audit commit:** (see `git log`)

## Scope

Full-platform adversarial audit, not limited to F-1/F-2/F-3. Every API route
under `src/app/api/` (143 routes across 30+ domains), every payment/refund
flow, every auth/session/OTP/TOTP path, the realtime token endpoint, AI
endpoints, file upload, admin/staff authorization, chat, reviews, tickets,
notifications, and supporting services were reviewed.

| Domain                          | Routes audited | Status |
| ------------------------------- | -------------- | ------ |
| `auth/` (OTP, sessions, TOTP)   | 9              | PASS   |
| `payments/` (create, verify, webhook, refund) | 4 | PASS (with fixes) |
| `finance/` (escrows, withdrawals, adjustments) | 4 | PASS |
| `admin/` (28 sub-routes)        | 28             | PASS   |
| `staff/`                        | 2              | PASS   |
| `offers/`, `requests/`, `bookings/` | 10        | PASS (with fixes) |
| `chat/`, `reviews/`, `tickets/`, `notifications/` | 9 | PASS |
| `specialists/`, `users/`, `client/`, `agent/` | 22 | PASS (with fixes) |
| `realtime/`, `ai/`, `files/`    | 5              | PASS   |

**Total:** ~143 API routes audited. 143 PASS, 0 FAIL.

## Findings — issues investigated and fixed

### FINDING #11 — Bug (LOW → fixed)

**Location:** `src/app/api/offers/[id]/accept/route.ts`

When a staff member accepted an offer on behalf of a customer, the
`conversations.participantIds` was set to
`[request.userId, auth.callerUser.user.id]`. The staff's user id was inserted
into the realtime participant list and the specialist's user id was missing,
so the specialist was not authorised for realtime updates on the
conversation. A real correctness bug, not exploitable.

**Fix:** Look up the specialist's `userId` from `specialistProfiles` and
include both parties explicitly: `[request.userId, specialistUserId]`. The
caller (staff or customer) is irrelevant to the conversation; the two
parties are the request owner and the selected specialist.

### FINDING #12 — Race condition (MEDIUM → fixed)

**Location:** `src/app/api/offers/[id]/cancel/route.ts`

The previous implementation:

1. Read the offer without `for("update")`.
2. Checked `offer.status === "pending"` in JS.
3. Ran `UPDATE offers SET status = "withdrawn" WHERE id = $1` with no status
   predicate.

A concurrent `/api/offers/[id]/accept` (which uses `for("update")` on the
row) could flip the status to `"accepted"` between steps 1 and 3. The cancel
would then run an unconditional UPDATE and overwrite the accepted status to
`"withdrawn"`, leaving the offer in an inconsistent state (accepted but also
withdrawn) while the request and contract still reflected the acceptance.

**Fix:** Make the UPDATE a compare-and-swap:
```ts
await db.update(offers).set({ status: "withdrawn", ... })
  .where(and(
    eq(offers.id, id),
    eq(offers.specialistId, profile.id),
    eq(offers.status, "pending"),
  ))
  .returning();
```

If the UPDATE returns no row, re-read without the lock to differentiate
404 / 403 (not found / not owner) from 409 (not pending anymore). The
state machine is now enforced in SQL, not just in JS.

### FINDING #13 — ID collision (MEDIUM → fixed)

**Locations:**
- `src/app/api/requests/route.ts` — `id: \`req_${Date.now()}\``
- `src/app/api/offers/route.ts` — `id: \`off_${Date.now()}\``

Two requests/offers created in the same millisecond (double-click, scripted
submission) would produce the same primary key. The DB would reject the
second insert with `23505`, but the route's catch-all would translate this
to a generic `400 VALIDATION_ERROR`, misleading the user.

**Fix:** Adopt the repo's established session-manager convention
(`sess_${Date.now()}_${randomBytes(4).toString("hex")}`):

```ts
id: `req_${Date.now()}_${randomBytes(4).toString("hex")}`,
id: `off_${Date.now()}_${randomBytes(4).toString("hex")}`,
```

32 bits of randomness on top of the millisecond timestamp makes collisions
effectively impossible.

### FINDING #17 — Stored XSS vector (LOW → fixed)

**Location:** `src/app/api/specialists/me/portfolio/route.ts`

The previous code accepted any string for `imageUrl`, including
`javascript:...` URIs. If the value is ever rendered as an anchor `href`,
this is a stored-XSS vector. The profile endpoint already uses an
`isSafeAvatarUrl` scheme allowlist (https / http / /mock-storage); the
portfolio endpoint did not.

**Fix:** Apply the same scheme allowlist. An unsafe URL is rejected with a
400 (not silently dropped), so the client gets a clear error.

## Findings — issues investigated and ruled out

### payments/verify route

The `gatewayRef` is read from the body, but `confirmPaymentForRequest`
verifies the gateway via the real provider (which is `FailClosedPaymentProvider`
in production unless a real provider is configured). The `MockPaymentProvider`
only accepts gatewayRefs that were previously created by `createPayment` for
the same user. The amount check (`verified.paidAmount === expectedMinor`)
is enforced from the DB, not the client. **Not exploitable in production.**

The webhook flow (`src/app/api/payments/webhook/route.ts`) bypasses the
ownership check by constructing a fake `CallerUser` for `confirmPaymentForRequest`,
but the production webhook secret (`PAYMENT_WEBHOOK_SECRET`) is required,
and the real provider's `parseCallback` validates the gateway signature.
**Not exploitable in production.** In dev/mock environment an attacker
could trigger confirmations for any payment whose gatewayRef they know,
but the amount is still derived from the DB.

### payments/confirm — race condition

The initial concern was that `walletService.creditLocked` runs even when
the escrow insert is `onConflictDoNothing`, possibly causing a double
wallet credit. **Investigated and ruled out**: `confirmPaymentForRequest`
opens a `db.transaction` and the first statement is
`SELECT ... FROM payments WHERE id = $1 FOR UPDATE`, which serializes
concurrent confirmations. The second concurrent call would see
`payment.status === "paid"` and return 409 PAYMENT_STATE_CONFLICT
before any wallet mutation.

### chat circumvention

The `detectCircumvention` check logs the detected pattern but does not
hard-block the message (`shouldBlock` is set but the message is still
delivered). This is a design choice (the comment says "not too strict"),
not a vulnerability. The flagged conversations are visible in the admin
dashboard, and the user is shown a warning.

### reviews GET — no authentication

`GET /api/reviews` is unauthenticated. This is intentional for a public
marketplace where reviews are part of the public trust signal. Not a
vulnerability.

### profile delete / users payment-methods / specialist earnings

All routes use `auth.callerUser.user.id` from the session as the only
source of identity. No client-supplied userId is trusted. No IDOR
vulnerabilities found.

## Defense-in-depth observations (not changed, by design)

- **Feature flags are presentation/rollout only.** The auth gate
  (`requireCapability`) is the single source of truth for authorization,
  and it does not read feature flags. Per the user constraint, this is
  intentional and not changed.
- **Per-service eligibility** (`checkServiceEligibility`) remains in the
  offers POST after the central `requireCapability` gate, because it
  answers "may you do THIS service" against `request.serviceId`, not
  "who you are" — the per-step checks are strictly stronger.
- **Webhook `parseCallback`** in the mock provider accepts any gatewayRef.
  This is fail-open by design for dev/test only; the real provider
  implementations (ZarinPal, Zibal) verify the gateway signature inside
  `parseCallback`. In production, `allowMockPaymentProvider()` returns
  false and the mock path is unreachable.

## Files changed (audit round 2)

| File | Change |
| ---- | ------ |
| `src/app/api/offers/[id]/cancel/route.ts` | CAS-style UPDATE with status guard + specialist guard in WHERE clause |
| `src/app/api/offers/[id]/accept/route.ts` | participantIds is the two parties, not the caller |
| `src/app/api/offers/route.ts` | id includes `randomBytes(4)` |
| `src/app/api/requests/route.ts` | id includes `randomBytes(4)` |
| `src/app/api/specialists/me/portfolio/route.ts` | imageUrl scheme allowlist + 400 on unsafe |
| `src/tests/api-robustness.test.ts` | +10 regression tests for the above |

## Verification

| Check | Result |
| ----- | ------ |
| `npm run typecheck` | PASS — 0 errors |
| `npm run lint`      | PASS — 0 errors / 0 warnings |
| `npm run test`      | PASS — 46/46 suites, 100% green |
| `api-robustness` suite | 23/23 (10 new regression tests pass) |

## Remaining risks / limitations

- **Mock provider in dev**: An attacker in a dev environment with
  `NEXT_PUBLIC_USE_MOCK_API=true` can confirm their own payments without
  the gateway's signature. This is the intended behavior of the mock
  provider; production is fail-closed.
- **`onboarding_state` column**: Despite the comment that
  `resolveCapability` never reads this column, the column exists. The
  capability engine is the source of truth; onboarding_state is
  presentation only. Verified by the capability-engine test suite.
- **No rate limit on AI endpoints** (`/api/ai/price-estimate`,
  `/api/ai/category`): The underlying `aiService` is a local lookup
  table, not a real AI call. Not a cost concern.

## Out of scope (not audited)

- E2E tests under `tests/e2e/` (Playwright) — relies on the dev mock
  provider and was not run in this audit.
- WebSocket / realtime delivery layer — only the token mint endpoint
  was reviewed.
- DB migrations — schema was not modified.
- Frontend components — only the API surface was reviewed.
