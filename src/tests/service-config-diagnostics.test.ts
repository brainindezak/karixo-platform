import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync("src/app/api/specialists/me/service-booking-configs/route.ts", "utf8");
const selectionHelper = readFileSync("src/services/specialist/primary-service-selection.ts", "utf8");

test("service-save failures retain safe operation/table tags across the primary-selection helper", () => {
  for (const [operation, table] of [
    ["claim.upsert", "specialist_services"],
    ["qualification.ensure", "specialist_service_qualifications"],
    ["configuration.upsert", "service_booking_configs"],
  ]) {
    assert.ok(selectionHelper.includes(`operation: "${operation}", table: "${table}"`)
      || route.includes(`operation = "${operation}"`), `${operation} is identified`);
    assert.ok(selectionHelper.includes(`table: "${table}"`)
      || route.includes(table), `${table} is identified`);
  }
  assert.match(route, /onStage:\s*\(stage\)\s*=>\s*\{\s*operation = stage\.operation;\s*table = stage\.table;/);
  assert.match(route, /safeServiceErrorCode\(error\)/);
  assert.match(route, /\[service-config\] save failed/);
  assert.doesNotMatch(route, /message:\s*error\.message/);
});
