import { safeServiceErrorCode } from "@/core/observability/error-code";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";

const rawDatabaseUrl = process.env.DATABASE_URL;

if (!rawDatabaseUrl) {
  throw new Error(
    "DATABASE_URL is required — set it to your PostgreSQL connection string " +
      "(e.g. a Supabase pooler URI) in the hosting environment."
  );
}

const databaseUrl: string = rawDatabaseUrl;

/**
 * Resolves the SSL config for the PostgreSQL connection.
 *
 * Supabase (and most managed hosts) REQUIRE TLS for remote connections. If a
 * Supabase connection string is used as-is, the `pg` driver would otherwise
 * connect without SSL and every query would fail with a `no pg_hba.conf entry
 * … SSL off` error — the classic "registration silently never persists"
 * failure mode. This resolves TLS the same way scripts/migrate.mjs already
 * does, so local dev (no SSL) and Supabase (SSL) both work out of the box.
 *
 * Precedence:
 *   1. DATABASE_SSL env override (true/false/require/verify-full).
 *   2. `?sslmode=` in DATABASE_URL (deferred to pg's native handling).
 *   3. Remote host ⇒ SSL (rejectUnauthorized:false, matching migrate.mjs).
 *      Local host ⇒ no SSL.
 */
function resolveSsl(): PoolConfig["ssl"] {
  const explicit = (process.env.DATABASE_SSL || "").trim().toLowerCase();
  if (explicit === "false" || explicit === "0" || explicit === "disable") return undefined;
  if (explicit === "true" || explicit === "1" || explicit === "require") {
    return { rejectUnauthorized: false };
  }
  if (explicit === "verify-full" || explicit === "verify-ca") {
    return { rejectUnauthorized: true };
  }

  try {
    const url = new URL(databaseUrl);
    // If the caller already set sslmode explicitly, don't override it.
    if (url.searchParams.has("sslmode")) return undefined;
    const host = url.hostname;
    const isLocal = ["localhost", "127.0.0.1", "::1", "0.0.0.0", "postgres", "db", "database"].includes(host);
    if (!isLocal) return { rejectUnauthorized: false };
  } catch {
    // Unparseable URL — leave SSL to pg's defaults rather than guessing.
  }
  return undefined;
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl,
    ssl: resolveSsl(),
    // Keep the pool from exhausting on serverless cold starts; Supabase's
    // pooler (port 6543, transaction mode) also works best with bounded pools.
    max: 10,
    idleTimeoutMillis: 30_000,
    // Standalone suites should exit after work completes, not wait on idle DB sockets.
    allowExitOnIdle: process.env.NODE_ENV === "test",
    connectionTimeoutMillis: 10_000,
    // A query with no timeout holds its connection until the client gives up.
    // With max: 10 that is all it takes to starve the whole application:
    // measured against a real pool, ten concurrent slow queries made every
    // other request wait 7 seconds. Postgres cancels the statement server-side
    // at statement_timeout, and query_timeout is the client-side backstop for
    // the case where the connection itself has gone away. 15s is far above any
    // legitimate query here (the slowest real endpoint is a few milliseconds)
    // and far below the point where a stuck query can take the site down.
    statement_timeout: 15_000,
    query_timeout: 20_000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

// Idle clients may emit errors after a disconnect. Keep the process alive and
// log only a bounded driver code, never an error message or connection details.
pool.on("error", (err) => {
  console.error("[db] PostgreSQL pool error", { code: safeServiceErrorCode(err) });
});

export const db = drizzle(pool);
