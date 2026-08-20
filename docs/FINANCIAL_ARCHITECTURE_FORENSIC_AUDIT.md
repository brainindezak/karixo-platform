# KARIXO Financial Architecture — Forensic Audit (Phase 1)

Date: 2026-08-20

## Scope and current flow

The current marketplace flow is implemented across `requests`, `offers`, `payments`, `transactions`, `escrows`, `wallets`, `refunds`, and `settlements`. The primary request flow is:

`request → accepted offer → specialist_selected → payment creation → payment confirmation → request.payment_confirmed → escrow → completion/release`.

Bookings are a parallel payment lifecycle using `booking_*` statuses. They are not yet unified with request payments under a contract/service-order model.

## Existing financial objects

| Object | Current meaning | Findings |
|---|---|---|
| `payments` | One request payment attempt | Decimal amount, commission and settlement fields; no explicit currency, idempotency key, contract/order, attempt table, or provider status history. |
| `transactions` | Mutable aggregate payment record | Has amount/commission/settlement but no immutable entry table, actor, currency, direction, or append-only constraints. `paymentId` is not a declared FK in the Drizzle model. |
| `escrows` | Payment hold and specialist payable aggregate | This is the strongest custodial-like concept: it is paired with a per-user wallet and named escrow. It is not a legal escrow implementation and needs product/legal terminology review. |
| `wallets` | Per-user available and locked balances | This is a custodial-wallet-shaped balance store, even though mutations are server-only. It must not be extended. It should be deprecated in favor of marketplace payables/settlement records, with historical data preserved. |
| `refunds` | Request-level refund workflow | Server derives amount, but enum lacks processing/failed and model lacks provider reference, fee adjustment, approver separation, and partial-refund accounting. |
| `settlements` | Specialist settlement row | Exists, but lacks contract/order reference, independent provider reference, specialist amount/platform fee split, idempotency and immutable status history. |

## Existing protections

- Request ownership checks exist in payment creation.
- Payment amount is derived from the accepted offer rather than trusted from a client amount.
- Payment confirmation is wrapped in a database transaction and attempts idempotency via gateway reference uniqueness and paid-state handling.
- Wallet writes are centralized in `src/services/wallet/wallet-service.ts` rather than exposed as admin balance-edit routes.
- Payment provider abstraction exists (`PaymentProvider`, ZarinPal, Zibal, Mock), including timeout handling and callback parsing hooks.
- RBAC includes finance transaction, commission, settlement and refund permissions.
- Refund creation is persisted and has an active-request uniqueness constraint.

## Critical findings / risks

1. **Custodial semantics:** `wallets.available_balance` and `locked_balance`, plus `walletService.creditLocked/release/refund`, represent user balances and must not be expanded. They conflict with the non-custodial marketplace boundary.
2. **Direct balance mutation:** SQL arithmetic updates are centralized, but still mutate a balance projection. The target architecture requires immutable financial entries as the authority and derived payables as projections. Existing records must be migrated, not deleted.
3. **Hard-coded fee:** `COMMISSION_RATE = 0.1` in `src/app/api/_lib/payments.ts` is not policy/version based and is not snapshotted on a contract.
4. **Money/currency ambiguity:** decimal values have no explicit currency column. Several service paths convert database decimals to JavaScript `number`, which is unsafe for authoritative monetary arithmetic.
5. **No contract/service-order financial snapshot:** payment anchors directly to a request/offer. There is no immutable total/fee/payment-policy snapshot.
6. **Ledger is not a ledger:** `transactions` is a mutable aggregate row. There is no append-only `transaction_entries` table with event type, direction, actor, provider reference and reversal support.
7. **Provider safety:** the default provider is `MockPaymentProvider` when no provider credentials are configured. This must be development/test-only; production must fail closed rather than simulate success.
8. **Webhook/idempotency gaps:** provider interface has callback parsing, but there is no persisted webhook receipt/idempotency table, amount/currency verification record, or provider reconciliation record.
9. **State coverage:** current payment enum mixes payment, escrow, service and settlement states. This allows conflicting lifecycle semantics and does not provide an explicit server-side transition matrix.
10. **Refund/settlement completeness:** refund and settlement models lack independent provider references, attempt histories, partial-refund sums/constraints and append-only transition audit entries.
11. **Parallel booking flow:** bookings have payment statuses separate from request payments and need a policy/contract adapter rather than another financial implementation.
12. **Auditability:** activity logging exists, but financial operations need immutable before/after audit records tied to transaction IDs and actors. Aggregate overwrites must be prohibited.

## Target migration direction

- Introduce `service_orders` (or a carefully selected contract table) as the financial anchor, preserving request/offer references.
- Add immutable, versioned `fee_policies` and `contract_fee_snapshots`.
- Add payment policy and payment-plan/milestone records.
- Add explicit `transaction_entries` and payment-attempt/provider-event records. Keep current aggregate tables as compatibility projections during migration.
- Add currency to every new financial record and use integer minor units for new authoritative calculations.
- Replace wallet reads in financial UI with transaction-derived `payables`, `pending settlement`, and `settled` totals. Do not delete old wallet rows; reconcile them into migration entries.
- Add server-side transition guards, idempotency keys, provider amount/currency verification, refund and settlement attempt records, and financial audit records.
- Make production provider configuration mandatory and prohibit mock success outside an explicitly non-production environment.

## Files audited

- `src/db/schema.ts`
- `src/app/api/_lib/payments.ts`
- `src/services/wallet/wallet-service.ts`
- `src/services/payment/payment-provider.ts`
- `src/services/payment/payment-service.ts`
- `src/app/api/payments/**`
- `src/app/api/refunds/**`
- `src/app/api/finance/**`
- `src/app/api/admin/finance/**`
- `src/app/api/admin/disputes/**`
- `src/app/admin/finance/**`
- `src/app/finance/**`
- `src/app/client/payment/**`
- `src/app/client/payments/**`
- `src/db/rbacSeed.ts`
- migrations `drizzle/0000_init_schema.sql` through `drizzle/0019_foreign_key_index_coverage.sql`

This audit is intentionally a prerequisite, not a claim that the target architecture has already been implemented. No existing financial data is deleted or rewritten by this phase.
