import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { managedPgConfig, safePgCode } from "../managed-postgres.mjs";

test("pg uses the reviewed target, application name and verified TLS", () => {
  const config = managedPgConfig(
    "postgresql://migrator@db.invalid:5433/karixo?sslmode=verify-full&application_name=migrate",
  );
  const { connectionParameters: effective } = new pg.Client(config); // no socket opened
  assert.equal(effective.host, "db.invalid");
  assert.equal(effective.port, 5433);
  assert.equal(effective.database, "karixo");
  assert.equal(effective.user, "migrator");
  assert.equal(effective.application_name, "migrate");
  assert.equal(effective.ssl.rejectUnauthorized, true);
  assert.equal(config.connectionTimeoutMillis, 10_000);
  assert.equal(managedPgConfig("postgres://migrator@[::1]/karixo").host, "::1");
});

test("rejects unsupported target overrides and TLS options before any connection", () => {
  const base = "postgresql://migrator@db.invalid/karixo";
  for (const url of [
    "not a URL", "https://migrator@db.invalid/karixo", "postgresql://migrator@db.invalid/",
    "postgresql://db.invalid/karixo", "postgresql://migrator@%2Ftmp/karixo",
    "postgresql://migrator@db.invalid/karixo%2Fother", `${base}#fragment`,
    ...[
      "sslmode=disable", "sslmode=require", "sslmode=verify-full&sslmode=disable",
      "ssl=false", "sslrootcert=custom", "host=other.invalid", "%68ost=other.invalid",
      "port=6432", "user=other", "database=other", "options=-csearch_path%3Dother",
      "connectionString=other", "application_name=a&application_name=b",
    ].map((query) => `${base}?${query}`),
  ]) assert.throws(() => managedPgConfig(url));
});

test("logging never forwards the connection error message", () => {
  assert.equal(safePgCode({ code: "28P01", message: "sensitive details" }), "28P01");
  assert.equal(safePgCode({ code: "unexpected long value", message: "sensitive details" }), "unavailable");
});
