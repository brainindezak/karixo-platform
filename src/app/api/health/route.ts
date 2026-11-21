import { db, pool } from "@/db";
import { sql } from "drizzle-orm";

import { managedPgConfig } from "../../../../scripts/managed-postgres.mjs";
import { managedTargetQuery, matchesManagedEndpoint, parseManagedTargetId } from "../../../../scripts/managed-target.mjs";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/** Readiness smoke check: connectivity and key schema/SELECT permissions. */
export async function GET() {
  try {
    await db.execute(sql`
      SELECT u.username, u.password_hash, u.locked_until, s.token_hash,
             r.bucket_key, p.id, m.id
      FROM public.users u
      CROSS JOIN public.sessions s
      CROSS JOIN public.rate_limit_buckets r
      CROSS JOIN public.payments p
      CROSS JOIN public.scheduled_runs m
      LIMIT 0
    `);
    const sha = process.env.KARIXO_RELEASE_SHA;
    if (process.env.KARIXO_GERDOO === "true") {
      if (!sha || !/^[a-f0-9]{40}$/.test(sha)) throw new Error("invalid_release_version");
      const env = process.env, target = parseManagedTargetId(env.KARIXO_MANAGED_TARGET_ID);
      const config = managedPgConfig(env.DATABASE_URL ?? "");
      if (!target || !matchesManagedEndpoint(config,env.KARIXO_MANAGED_TARGET_ENDPOINT) || (await pool.query(managedTargetQuery(target,config.database,config.user))).rows[0]?.matched !== true) throw new Error("managed_target_unverified");
      return Response.json({ ok: true, release: sha }, { headers });
    }
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
