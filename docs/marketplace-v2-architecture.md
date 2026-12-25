# Karixo Marketplace v2 — Architecture Audit & Target Design

Base: `main` @ `3d3e705454d1f3c049974c3b4949277994f3b79a` (includes PR #78 offers-RLS fix).
Status: audit complete; implementation in progress on the same branch.

## 1. Current architecture map (verified in source, not filenames)

| Area | Current behaviour | Problem vs target | Key files / tables |
|---|---|---|---|
| Request publish | Client creates `requests` row (`created`) → publish → `waiting_for_offers`. No visibility/source concept — every open request is public. | No invite-only/mixed requests; no source channel. | `api/requests`, `workflows/request-transition`, `requests` |
| Discovery | Specialists list via safe view `karixo_marketplace_requests` (waiting/offers_received, safe columns, dev-seed excluded). Detail falls back to the view in `fetchRequestDetail`. | View has no visibility filter yet. | `slice.ts`, view from 0088 |
| Offer submit | Specialist POSTs offer; RLS read via 0129 accessor (`karixo_rls_request_offer_context`) + INSERT policy `karixo_rls_request_accepting_offers`. Central qualification in write tx. | Accessor/policy know nothing about invitations. | `api/offers`, 0129 |
| Specialist search | `explore/specialists` + profile page; booking is the only CTA (direct booking). **No invitation entity exists.** | Path B must be invite → offer → accept, not direct contract. | `api/explore/specialists`, `api/bookings` |
| Acceptance | Atomic: offer accepted, others rejected, request `specialist_selected`, conversation opened, `createContractFromAcceptance` snapshots fee policy (customer fee already forced 0, default specialist fee 5%). Response still says `nextStep:"payment"` and «برای ادامه، پرداخت را انجام دهید». | Customer is redirected into escrow payment — must be removed for new contracts. | `api/offers/[id]/accept`, `contract-service.ts` |
| Customer payment | `payments/create` → escrow + Zibal/Zarinpal/mock attempt → callback/verify → `payment_confirmed` → contact unlock → settlement → wallet payout. Full upfront escrow. | Violates principles 1–3 for new projects. Must retire for v2 contracts; keep for legacy. | `_lib/payments.ts`, `payment-service.ts`, `zibal-provider.ts`, `escrows`, `payments`, `payment_attempts` |
| Direct booking | Slot-based booking; priced direct bookings immediately create the same contract snapshot (`createContractForDirectBooking`, basis `bilaterally_approved_final_amount`) + deposit columns; completion via booking PATCH. | Deposit/payment initiation must not apply to new bookings; completion must become specialist declaration + commission. | `api/bookings`, `api/bookings/[id]`, `bookings` |
| Completion | Specialist `complete_service` (note/evidence) → customer `confirm_completion` → escrow capture → `waiting_settlement` → `settled` → wallet. Final amount only via bilateral `contract_amount_versions` approval rounds. | Target: specialist declares completion + final amount + direct-receipt; commission issued then; customer confirm is final close. | `request-transition`, `contracts/[id]/amount-versions` |
| Commission | Versioned `fee_policies` (super-admin + step-up + reason + audit, customer fee hard-zero, default 5%); contract snapshots policy id+version at acceptance. Invoices issued by specialist POST after bilateral final amount + completed workflow (`issueCommissionInvoice`); first-contract exemption via DB claim `karixo_try_claim_first_contract_commission` + snapshot trigger (0117). Money is integer minor units; `percentOf` = floor(amount×bps/10000). | Invoice **payment** via Zibal does not exist (issuance + admin list + reconciliation only). No rounding doc/test for the new model. | `feeEngine`, `contract-amounts`, `commission-invoice-service`, `commission_invoices` |
| Zibal | Solid provider: request→trackId, verify with strict proof (status=1, orderId, amount, refNumber), result 202 unpaid / 100·201 paid-or-replay. Callback never trusted alone (existing customer path). Mock provider exists for tests. | No commission-purpose adapter/flow yet; callback route is customer-escrow specific. | `zibal-provider.ts`, `payments/callback|verify` |
| Specialist lock | **None.** A specialist with issued unpaid commission keeps full access. | Central guard required (§11 of mission). | — |
| Disputes | `disputes` table + admin decision route; amount-version dispute state blocks invoicing. | No admin void-of-invoice path tied to dispute decisions. | `api/admin/disputes`, `disputes` |
| Notifications/audit | Signed notification RPC + activity log everywhere. | Invitation/commission events need entries in existing operation taxonomy. | `_lib/notify.ts`, `_lib/activity.ts` |

## 2. Target design (v2)

Two acquisition channels, one post-acceptance workflow. Contracts carry
`paymentTerms.workflowVersion`: `v1_escrow` (legacy default for rows without the
marker) or `v2_direct` (every contract created after this mission). Legacy
contracts/bookings/payments/escrows keep their exact behaviour and history;
nothing is rewritten or deleted.

- **Path A (public marketplace):** request `visibility='public'` →
  `source_channel='public_marketplace'`. Unchanged entry, v2 acceptance.
- **Path B (specialist search):** customer sends a **specialist invitation**
  (new `specialist_invitations` table) against an existing open request or a
  new short-form request; `visibility='invite_only'` (`source_channel='specialist_search_invitation'`)
  or mixed (`visibility='public'` + invitations, `source_channel='mixed_marketplace'`).
  Invited specialist submits a normal offer; acceptance is the identical
  `createContractFromAcceptance` path. Invitation alone creates no contract,
  no commission, no payment.
- **Acceptance (both paths):** atomic (existing tx) + close invitations
  (`closed_after_acceptance`), snapshot fee policy **and** workflow version,
  `nextStep:"workspace"`, **no payment intent, no escrow, no payment plan**
  for v2. Contact is visible to both parties from acceptance (workspace).
- **Execution:** existing request state machine (start from
  `specialist_selected` already legal). Amount/scope changes only via the
  existing bilateral `contract_amount_versions` (approved revisions are the
  ceiling for the final amount).
- **Completion declaration (specialist):** `complete_service` carries
  `finalAmountMinor` + `directReceiptConfirmed=true` for v2. Server validates
  amount consistency (≤ latest bilaterally approved amount; contract amount
  when no change version exists), records a specialist-approved **final**
  amount version, transitions to `service_completed`, notifies the customer,
  and issues the commission invoice immediately (first-project exemption
  claimed atomically in DB; otherwise 5% snapshot rate, integer floor
  rounding). Customer `confirm_completion` afterwards approves the final
  version and closes the project; a customer problem report opens a dispute,
  and an admin decision may void the invoice (reason + audit; quota restore
  only on explicit audited flag).
- **Commission payment:** new `commission_payment_attempts` + dedicated
  callback. Zibal request → trackId stored → redirect → callback identifies
  the attempt only → server Verify (strict track/order/amount/ref proof) →
  one atomic tx marks attempt succeeded + invoice paid. Replay (Zibal 201)
  is idempotent. Timeout/unknown stays pending for reconciliation; retry
  creates a new attempt with its own idempotency key. No secrets in logs.
- **Global specialist lock:** derived, not a flag — any invoice with
  `status='issued'` (unpaid, unvoided) locks the specialist. Central guard in
  `requireCallerUser` (APIs) returns `423 SPECIALIST_COMMISSION_DUE` +
  payment path; page guard redirects specialist pages to the commission
  payment page. Exemptions: commission payment/list/issue APIs, Zibal
  callback/verify, tickets (support/objection), auth/session, notifications,
  and essential continuation of already-accepted projects (completion
  declaration, amount decisions, project chat). Customers/staff unaffected.
  Lock is DB-derived, so logout/login, old sessions, direct URLs and other
  devices cannot bypass it.
- **Direct bookings:** new bookings become v2 (contract snapshot v2, no
  deposit collection, no payment intent/preview); their completion uses the
  same declaration → invoice → lock path (bookingId branch). Legacy bookings
  with collected money stay v1.
- **RLS:** invitations are participant-scoped; the marketplace view excludes
  `invite_only`; the 0129 accessor and the offers INSERT policy
  (`karixo_rls_request_accepting_offers`) learn the invitation rule inside
  SECURITY DEFINER helpers — no base policy widening. Runtime role keeps
  least privilege; sensitive functions REVOKE PUBLIC + grant runtime.

## 3. State machines (separate, linked)

- Request: `created → waiting_for_offers → offers_received → specialist_selected
  → service_started → service_completed → customer_confirmed → settled(v1 only)`
  (+ `disputed`, `cancelled`). v2 never enters `waiting_payment/payment_confirmed/
  waiting_settlement` (those remain v1 states).
- Invitation: `pending → viewed → declined | expired | withdrawn | closed_after_acceptance`.
- Offer: `pending → accepted | rejected | withdrawn | expired` (existing enum;
  `updated` is represented by re-proposal rules already present — price edits
  go through the existing offer PATCH, not a new status).
- Contract: `active → completed | cancelled | disputed` (existing varchar;
  v2 completion sets `completed` at customer confirm close).
- Commission invoice: `issued → paid | voided` (+ existing `overdue` display
  derivation in reconciliation; stored status stays `issued` until paid/voided).
- Commission attempt: `created → redirected → callback_received → verifying →
  succeeded | failed | unknown → reconciliation_required`.

## 4. Money rules

- Currency TOMAN minor units (existing `money.ts`); Zibal amount = minor × 10 (rial).
- Commission = `floor(finalAmountMinor × rateBps / 10000)`; percentage policies
  store percent with 2dp so bps = round(pct×100) (existing `percentOf`).
  A computed 0 on a positive final amount is treated as exempt-zero (no invoice
  row) — documented, tested. Fixed-fee policies keep existing semantics.
- First completed project per specialist: DB-claimed exactly once
  (`specialist_first_commission_redemptions.specialist_id` PK), bound to the
  specialist account identity, never session/cookie.
