import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/db";
import { statuses } from "@/core/identity/domain";
import { requireStaffAccess } from "@/app/api/_lib/authorization";
import { requireRecentStepUp } from "@/app/api/_lib/step-up";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { pilotEnvironment, pilotReviewer } from "@/services/identity/pilot-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const response = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } });
const failure = (error: string, status: number) => response({ error }, status);
const filters = z.object({ case: z.uuid().nullable(), status: z.enum(statuses).nullable() });

/** An allowlisted, stepped-up staff observer may read metadata, never grant levels or change policy. */
export async function GET(req: NextRequest) {
  if (!pilotEnvironment(process.env)) return failure("NOT_FOUND", 404);
  try {
    const auth = await requireStaffAccess(req, "admin.specialists.verify");
    if (!auth.ok) return failure("REVIEW_NOT_ALLOWED", auth.res.status);
    const { id, role } = auth.ctx.user;
    if (!pilotReviewer(process.env, id, role)) return failure("REVIEW_NOT_ALLOWED", 403);
    if (!(await requireRecentStepUp(req, id)).ok) return failure("STEP_UP_REQUIRED", 403);
    if (await enforceRateLimit(req, "identity-pilot-admin-read", { max: 45, windowMs: 60_000 }, id)) return failure("RATE_LIMITED", 429);
    const parsed = filters.safeParse({ case: req.nextUrl.searchParams.get("case"), status: req.nextUrl.searchParams.get("status") });
    if (!parsed.success || (parsed.data.case && parsed.data.status)) return failure("INVALID_FILTER", 400);
    const c = await pool.connect();
    let destroy = false;
    try {
      await c.query("BEGIN");
      const caseId = parsed.data.case;
      let data;
      if (caseId) {
        const { rows: [header] } = await c.query(`SELECT c.id,c.status,c.policy_version,c.created_at,c.finished_at,
          c.profile_version,(p.state='CHANGE_REVIEW') AS change_review FROM identity_verification_cases c
          JOIN identity_profiles p ON p.user_id=c.user_id WHERE c.id=$1 FOR SHARE OF c`, [caseId]);
        if (!header) { await c.query("ROLLBACK"); return failure("NOT_FOUND", 404); }
        const steps = (await c.query(`SELECT s.step,s.source,s.status,s.reason,s.checked_at,r.http_status,r.latency_ms
          FROM identity_verification_steps s LEFT JOIN identity_provider_results r USING(case_id,step) WHERE s.case_id=$1 ORDER BY s.checked_at`, [caseId])).rows;
        const events = (await c.query(`SELECT event,occurred_at FROM identity_audit_logs WHERE case_id=$1
          ORDER BY occurred_at DESC LIMIT 50`, [caseId])).rows;
        data = { case: header, steps, events };
      } else {
        const { rows } = await c.query(`SELECT c.id,c.status,c.policy_version,c.created_at,c.finished_at,
          (p.state='CHANGE_REVIEW') AS change_review FROM identity_verification_cases c JOIN identity_profiles p ON p.user_id=c.user_id
          WHERE ($1::text IS NULL OR c.status=$1) ORDER BY c.created_at DESC LIMIT 50`, [parsed.data.status]);
        data = { cases: rows };
      }
      await c.query("INSERT INTO identity_staff_access_logs(actor_id,action,case_id) VALUES ($1,$2,$3)", [id, caseId ? "CASE_READ" : "QUEUE_READ", caseId]);
      await c.query("COMMIT");
      return response(data);
    } catch {
      try { await c.query("ROLLBACK"); } catch { destroy = true; }
      return failure("IDENTITY_TEMPORARILY_UNAVAILABLE", 503);
    } finally { c.release(destroy); }
  } catch { return failure("IDENTITY_TEMPORARILY_UNAVAILABLE", 503); }
}
