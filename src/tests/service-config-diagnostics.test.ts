import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync("src/app/api/specialists/me/service-booking-configs/route.ts", "utf8");

test("service save failures carry safe SQLSTATE, operation, and table tags", () => {
  for (const [operation, table] of [
    ["claim.upsert", "specialist_services"],
    ["qualification.ensure", "specialist_service_qualifications"],
    ["configuration.upsert", "service_booking_configs"],
  ]) {
    assert.ok(route.includes(`operation = "${operation}"`), `${operation} is identified`);
    assert.ok(route.includes(table), `${table} is identified`);
  }
  assert.match(route, /safeServiceErrorCode\(error\)/);
  assert.match(route, /\[service-config\] save failed/);
  assert.doesNotMatch(route, /message:\s*error\.message/);
});
