import type { NextRequest } from "next/server";
import { z } from "zod";
import { pool } from "@/db";
import { assuranceKinds, statuses } from "@/core/identity/domain";
import { isSameOriginKivMutation } from "@/core/kiv/request-security";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { identityTransaction } from "@/services/identity/transactions";
import { decideAssurance, setStricterPolicy } from "@/services/identity/review";
import { pilotFingerprintKey } from "@/services/identity/pilot-config";
import { IdentityChanges, changeKey } from "@/services/identity/changes";
import { apiIrForStaging } from "@/services/identity/apiir";
import { boundedIdentityBody, identityError, identityStaff, reject, reply, reviewReason } from "../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const filters = z.object({ case: z.uuid().nullable(), status: z.enum(statuses).nullable(), kind: z.enum(assuranceKinds).nullable(), after: z.uuid().nullable(), changes: z.literal("1").nullable(), change: z.uuid().nullable() });
const actions = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("case"), id: z.uuid(), action: z.enum(["ACCEPT_DOCUMENT","REJECT","REFER","SUSPEND"]), reason: reviewReason }),
  z.strictObject({ type: z.literal("change"), id: z.uuid(), action: z.enum(["RECOMMEND_CHANGE","CONFIRM_CHANGE","REJECT","SUSPEND"]), reason: reviewReason }),
  z.strictObject({ type: z.literal("policy"), slug: z.string().min(1).max(200), reason: z.enum(["REGULATORY","FRAUD_RISK","SAFETY"]) }),
]);
export async function GET(req: NextRequest) {
  try {
    const actor = await identityStaff(req);
    if (actor.response) return actor.response;
    if (await enforceRateLimit(req,"identity-pilot-admin-read",{max:45,windowMs:60_000},actor.id)) return reject("RATE_LIMITED",429);
    const q = req.nextUrl.searchParams;
    const parsed = filters.safeParse({ case:q.get("case"), status:q.get("status"), kind:q.get("kind"), after:q.get("after"), changes:q.get("changes"), change:q.get("change") });
    if (!parsed.success) return reject("INVALID_FILTER",400);
    const { case: id, status, kind, after, changes, change } = parsed.data;
    if ([id,changes,change].filter(Boolean).length>1 || ((id || changes || change) && (status || kind)) || ((id || change) && after)) return reject("INVALID_FILTER",400);
    return await identityTransaction(pool, async (c) => {
      let data;
      if (id) {
        const { rows: [header] } = await c.query(`SELECT v.id,v.kind,v.status,v.policy_version,v.created_at,v.finished_at,v.profile_version,
          (p.state='CHANGE_REVIEW') AS change_review FROM identity_verification_cases v JOIN identity_profiles p ON p.user_id=v.user_id WHERE v.id=$1`,[id]);
        if (!header) return reject("NOT_FOUND",404);
        const steps = (await c.query(`SELECT s.step,s.source,s.status,s.reason,s.checked_at,r.http_status,r.latency_ms,r.matching,r.liveness,r.speech
          FROM identity_verification_steps s LEFT JOIN identity_provider_results r USING(case_id,step) WHERE s.case_id=$1 ORDER BY s.checked_at`,[id])).rows;
        const events = (await c.query("SELECT event,occurred_at FROM identity_audit_logs WHERE case_id=$1 ORDER BY occurred_at DESC LIMIT 50",[id])).rows;
        const decisions = (await c.query("SELECT reviewer_id,decision,reason,created_at FROM identity_review_decisions WHERE case_id=$1 ORDER BY id DESC LIMIT 50",[id])).rows;
        const professional = (await c.query("SELECT service_slug,credential_type,(document_id IS NOT NULL) has_document FROM professional_credentials WHERE case_id=$1",[id])).rows[0];
        data = { case:header,steps,events,decisions,professional };
      } else if (change) {
        const { rows:[header] } = await c.query(`SELECT id,kind,state,reason,created_at,decided_at,dependency_snapshot,(proposed_ciphertext IS NOT NULL) ready FROM identity_change_requests WHERE id=$1`,[change]);
        if (!header) return reject("NOT_FOUND",404);
        const decisions = (await c.query("SELECT reviewer_id,decision,reason,created_at FROM identity_review_decisions WHERE change_id=$1 ORDER BY id DESC LIMIT 50",[change])).rows;
        data = { change:header,decisions };
      } else if (changes) {
        const { rows } = await c.query(`SELECT id,kind,state,reason,created_at,decided_at FROM identity_change_requests v
          WHERE ($1::uuid IS NULL OR (v.created_at,v.id)<(SELECT a.created_at,a.id FROM identity_change_requests a WHERE a.id=$1)) ORDER BY v.created_at DESC,v.id DESC LIMIT 51`,[after]);
        data = { changes:rows.slice(0,50),next:rows.length>50 ? rows[49].id : null };
      } else {
        const { rows } = await c.query(`SELECT v.id,v.kind,v.status,v.policy_version,v.created_at,v.finished_at,(p.state='CHANGE_REVIEW') AS change_review
          FROM identity_verification_cases v JOIN identity_profiles p ON p.user_id=v.user_id
          WHERE ($1::text IS NULL OR v.status=$1) AND ($2::text IS NULL OR v.kind=$2)
          AND ($3::uuid IS NULL OR (v.created_at,v.id)<(SELECT a.created_at,a.id FROM identity_verification_cases a WHERE a.id=$3)) ORDER BY v.created_at DESC,v.id DESC LIMIT 51`,[status,kind,after]);
        data = { cases:rows.slice(0,50),next:rows.length>50 ? rows[49].id : null };
      }
      await c.query("INSERT INTO identity_staff_access_logs(actor_id,action,case_id,change_id) VALUES($1,$2,$3,$4)",[actor.id, id ? "CASE_READ" : change ? "CHANGE_READ" : changes ? "CHANGE_QUEUE_READ" : "QUEUE_READ",id,change]);
      return reply(data);
    });
  } catch (e) { return identityError(e); }
}
export async function POST(req: NextRequest) {
  try {
    const actor = await identityStaff(req,true);
    if (actor.response) return actor.response;
    if (!isSameOriginKivMutation(req)) return reject("ORIGIN_REQUIRED",403);
    if (await enforceRateLimit(req,"identity-admin-decision",{max:12,windowMs:60_000},actor.id)) return reject("RATE_LIMITED",429);
    const parsed = actions.safeParse(await boundedIdentityBody(req));
    if (!parsed.success) return reject("INVALID_INPUT",400);
    const d = parsed.data;
    if (d.type === "policy") return reply(await setStricterPolicy(pool,actor,d.slug,d.reason));
    if (d.type === "case") return reply(await decideAssurance(pool,actor,d.id,d.action,d.reason));
    const key = pilotFingerprintKey(process.env);
    const secret = key && changeKey(process.env,key);
    if (!key || !secret) return reject("IDENTITY_TEMPORARILY_UNAVAILABLE",503);
    return reply(await new IdentityChanges(pool,key,secret,apiIrForStaging()).review(actor,d.id,d.action,d.reason));
  } catch (e) { return identityError(e); }
}
