import { checkServerIdentity } from "node:tls";

// Shared by the explicit managed migration and its workflow backfill.
// For managed operations use a direct,
// certificate-verified PG connection (add a trusted CA via NODE_EXTRA_CA_CERTS).
export function managedPgConfig(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("Invalid DATABASE_URL");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const port = url.port ? Number(url.port) : 5432;
  const database = decodeURIComponent(url.pathname.slice(1));
  const user = decodeURIComponent(url.username);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !host || /[%/\\,]/.test(host) ||
      !user || !database || /[\0/]/.test(database) || user.includes("\0") || url.hash || port < 1) {
    throw new Error("DATABASE_URL must specify one PostgreSQL host, role and database");
  }
  // No URI query parameter may override the reviewed target or TLS policy.
  // Pass discrete fields to pg rather than re-parsing an untrusted URI there.
  const accepted = new Set(["sslmode", "application_name"]);
  for (const key of url.searchParams.keys()) {
    if (!accepted.has(key) || url.searchParams.getAll(key).length !== 1) {
      throw new Error("Unsupported or repeated managed PostgreSQL URL parameter");
    }
  }
  const sslMode = url.searchParams.get("sslmode");
  if (sslMode !== null && sslMode !== "verify-full") {
    throw new Error("Managed migrations require sslmode=verify-full or no sslmode override");
  }
  return {
    host, port, database, user,
    password: decodeURIComponent(url.password) || undefined,
    application_name: url.searchParams.get("application_name") ?? undefined,
    ssl: { rejectUnauthorized: true, checkServerIdentity: (_tlsHost, cert) => checkServerIdentity(host, cert) },
    connectionTimeoutMillis: 10_000,
  };
}

export function safePgCode(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]{1,24}$/.test(error.code) ? error.code : "unavailable";
}

// Default migrate is development only. pg URL query fields can override host
// or TLS, so never forward a connection string or unchecked PG* overrides.
export function localPgConfig(value) {
  const url = new URL(value);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "::1"].includes(host) ||
      !url.username || !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.hash) throw new Error("INVALID_LOCAL_DATABASE");
  const allowed = new Set(["host", "sslmode"]);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1) throw new Error("INVALID_LOCAL_DATABASE_PARAMETER");
  }
  const socket = url.searchParams.get("host");
  const sslmode = url.searchParams.get("sslmode");
  if ((socket !== null && (!/^\/[a-zA-Z0-9_./-]+$/.test(socket) || socket.split("/").includes(".."))) ||
      (sslmode !== null && sslmode !== "disable")) throw new Error("INVALID_LOCAL_DATABASE_PARAMETER");
  return {
    host: socket ?? (host === "localhost" ? "127.0.0.1" : host),
    port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: url.pathname.slice(1), ssl: false, connectionTimeoutMillis: 10_000,
  };
}
