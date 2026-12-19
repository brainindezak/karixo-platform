import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("drizzle/0116_direct_booking_contract_link.sql", "utf8");
const route = readFileSync("src/app/api/bookings/route.ts", "utf8");
const service = readFileSync("src/services/finance/contract-service.ts", "utf8");

assert.match(migration, /service_contracts_exactly_one_origin_check/,
  "each contract must belong to exactly one marketplace request or booking");
assert.match(migration, /service_contracts_booking_id_unique/,
  "a direct booking must have at most one financial contract");
assert.match(migration, /b\.user_id = customer_user_id AND b\.specialist_id = specialist_id/,
  "direct-contract insertion is scoped to the booking's actual participants");
assert.match(migration, /b\.booking_type = 'direct'/,
  "approval-required and legacy booking records cannot be linked through the direct-booking insert path");
assert.match(service, /createContractForDirectBooking/);
assert.match(service, /amountKind: "estimate"[\s\S]*?serviceOutcome: "planned"/,
  "the configured service price is only an estimate until bilateral final approval");
assert.match(route, /finalBookingType === "direct"[\s\S]*?createContractForDirectBooking\(tx/,
  "contract snapshot creation shares the booking transaction");
assert.match(route, /leftJoin\(serviceContracts, eq\(serviceContracts\.bookingId, bookings\.id\)\)/,
  "the booking list only exposes the linked contract to the already-authorized participant query");
assert.match(migration, /workflow_status NOT IN \('service_completed','customer_confirmed','waiting_settlement','settled','completed'\)/,
  "invoice/final amount eligibility requires a completed marketplace request or booking");
assert.match(migration, /karixo_contract_has_commission_invoice/,
  "DB-level amendment lock must work even when invoice rows are hidden by RLS");
console.log("Direct booking ↔ versioned contract boundary: 10 assertions passed");
