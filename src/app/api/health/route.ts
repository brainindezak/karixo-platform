import { db, pool } from "@/db";
import { sql } from "drizzle-orm";

import { runtimePgConfig } from "../../../../scripts/managed-postgres.mjs";
import { managedTargetProof } from "../../../../scripts/managed-target.mjs";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/** Readiness smoke check: connectivity and key schema/SELECT permissions. */
export async function GET() {
  try {
    await db.execute(sql`
      SELECT u.username, u.must_change_password, s.id,
             r.bucket_key, p.id, m.id
      FROM public.users u
      CROSS JOIN public.sessions s
      CROSS JOIN public.rate_limit_buckets r
      CROSS JOIN public.payments p
      CROSS JOIN public.scheduled_runs m
      LIMIT 0
    `);
    const env = process.env;
    const managedRuntime = env.KARIXO_MANAGED_RUNTIME === "true";
    const sha = env.KARIXO_RELEASE_SHA;
    if (managedRuntime && (!sha || !/^[a-f0-9]{40}$/.test(sha))) throw new Error("invalid_release_version");

    if (managedRuntime) {
      const config = runtimePgConfig(env.DATABASE_URL ?? "", env);
      const proof = managedTargetProof(env, config);
      if ((await pool.query(proof.text, proof.values)).rows[0]?.matched !== true) {
        throw new Error("managed_target_unverified");
      }
    }
    return Response.json(managedRuntime ? { ok: true, release: sha } : { ok: true }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
