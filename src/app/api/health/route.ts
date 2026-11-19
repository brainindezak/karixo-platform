import { db } from "@/db";
import { sql } from "drizzle-orm";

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
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
