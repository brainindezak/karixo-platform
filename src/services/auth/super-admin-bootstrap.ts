// ─── CREATE-ONLY ENVIRONMENT SUPER-ADMIN BOOTSTRAP ─────────────────────────
// This is a one-time insert, never an upsert or account-adoption mechanism.
// Any existing username or super_admin identity is an immutable conflict.

import { safeServiceErrorCode } from "@/core/observability/error-code";
import { randomInt, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { hashPassword } from "@/core/security/password";
import { signedAuthTxCall } from "@/services/auth/signed-auth-db";
import {
  SUPER_ADMIN_ENV_KEYS,
  readSuperAdminEnv,
} from "@/core/auth/super-admin-env";

export {
  SUPER_ADMIN_ENV_KEYS,
  readSuperAdminEnv,
  superAdminConfigured,
  type SuperAdminEnvConfig,
} from "@/core/auth/super-admin-env";

export interface BootstrapOutcome {
  status: "created" | "conflict" | "not_configured" | "failed";
  userId?: string;
  message?: string;
}

// Coalesce only concurrent calls in this process. A later invocation always
// reaches the database and reports a conflict rather than reusing stale state.
let inFlight: Promise<BootstrapOutcome> | null = null;

export async function ensureSuperAdminFromEnv(): Promise<BootstrapOutcome> {
  if (inFlight) return inFlight;
  const current = runBootstrap().catch((err) => {
    const code = safeServiceErrorCode(err);
    console.error("[super-admin-bootstrap] failed", { code });
    return { status: "failed" as const, message: code };
  });
  inFlight = current;
  try {
    return await current;
  } finally {
    if (inFlight === current) inFlight = null;
  }
}

/** Test hook; production code should never need to clear the request coalescer. */
export function resetSuperAdminBootstrapCache(): void {
  inFlight = null;
}

async function runBootstrap(): Promise<BootstrapOutcome> {
  const config = readSuperAdminEnv();
  if (!config.configured) {
    return { status: "not_configured", message: config.problem };
  }

  // Credential creation is independent of runtime user-row visibility. The
  // signed SQL operation performs the conflict checks and all inserts under
  // one transaction, including when RLS is enabled.
  await ensureAuthSchema();
  const passwordHash = config.credentialSource === "hash"
    ? (process.env[SUPER_ADMIN_ENV_KEYS.passwordHash] as string).trim()
    : await hashPassword(process.env[SUPER_ADMIN_ENV_KEYS.password] as string);
  const userId = `usr_sa_${randomUUID()}`;
  const phone = config.phone ?? `000000${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`;

  const result = await db.transaction((tx) => signedAuthTxCall<{
    rows: Array<{ outcome: "created" | "conflict"; created_user_id: string | null }>;
  }>(
    tx,
    (xid, nonce) => `karixo.auth.super-admin.bootstrap.create.v1|${xid}|${nonce}|${userId}|${config.username}|${phone}|${config.firstName}|${config.lastName}|${passwordHash}`,
    (xid, nonce, signature) => sql`SELECT * FROM public.karixo_auth_super_admin_bootstrap_create(
      ${userId},${config.username},${phone},${config.firstName},${config.lastName},${passwordHash},
      ${xid}::bigint,${nonce}::uuid,${signature})`,
  ));

  const outcome = result.rows[0];
  if (outcome?.outcome === "created" && outcome.created_user_id === userId) {
    console.info("[super-admin-bootstrap] created initial super admin");
    return { status: "created", userId };
  }
  if (outcome?.outcome === "conflict") {
    return { status: "conflict", message: "SUPER_ADMIN_BOOTSTRAP_CONFLICT" };
  }
  throw new Error("super-admin bootstrap returned an invalid result");
}
