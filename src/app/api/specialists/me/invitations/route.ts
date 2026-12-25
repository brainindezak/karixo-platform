import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { specialistInvitations } from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { runWithRlsUserIdentity, withRlsUserTransaction } from "@/db/rls-identity";

const privateHeaders = { "Cache-Control": "private, no-store" };

// ─── GET: invitations addressed to the signed-in specialist ───────────────
// Resolved through the narrow 0130 definer accessor (identity-bound), which
// returns the request's public columns plus the caller's own offer state —
// never the customer id or address of an invite-only request.
export async function GET(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    const rows = await runWithRlsUserIdentity(
      { kind: "user", subject: auth.callerUser.user.id },
      () => db.execute(sql`SELECT * FROM public.karixo_rls_my_invitations()`),
    );
    const data = (rows.rows as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.invitation_id),
      status: String(row.invitation_status),
      note: row.note ?? null,
      expiresAt: row.expires_at ?? null,
      respondedAt: row.responded_at ?? null,
      createdAt: row.invitation_created_at ?? null,
      request: {
        id: String(row.request_id),
        title: row.title ?? null,
        description: row.description ?? null,
        categoryId: row.category_id ?? null,
        serviceId: row.service_id ?? null,
        provinceId: row.province_id ?? null,
        cityId: row.city_id ?? null,
        budgetMin: row.budget_min == null ? null : Number(row.budget_min),
        budgetMax: row.budget_max == null ? null : Number(row.budget_max),
        isUrgent: Boolean(row.is_urgent),
        status: String(row.request_status),
        visibility: row.visibility ?? null,
        sourceChannel: row.source_channel ?? null,
        preferredDate: row.preferred_date ?? null,
        createdAt: row.request_created_at ?? null,
        customerFirstName: row.customer_first_name ?? null,
        customerLastName: row.customer_last_name ?? null,
      },
      myOfferId: row.offer_id ?? null,
    }));
    return NextResponse.json({ success: true, data }, { headers: privateHeaders });
  });
}

// ─── POST: respond to an invitation (viewed / declined) ───────────────────
// Declining is final for this invitation; preparing an offer does not change
// invitation state (acceptance closes all live invitations atomically).
export async function POST(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    let body: { invitationId?: unknown; action?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }
    const invitationId = typeof body.invitationId === "string" ? body.invitationId.trim() : "";
    const action = body.action === "viewed" || body.action === "declined" ? body.action : null;
    if (!invitationId || !action) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "شناسه دعوت و عملیات الزامی است" }, { status: 400 });
    }

    const result = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
      const [current] = await tx.select().from(specialistInvitations)
        .where(eq(specialistInvitations.id, invitationId)).limit(1);
      if (!current || current.specialistUserId !== auth.callerUser.user.id) return { kind: "not_found" as const };
      const transitionable =
        action === "viewed"
          ? current.status === "pending"
          : current.status === "pending" || current.status === "viewed";
      if (!transitionable) return { kind: "conflict" as const, status: current.status };
      const now = new Date();
      const [updated] = await tx.update(specialistInvitations)
        .set({
          status: action,
          respondedAt: action === "declined" ? now : current.respondedAt,
          updatedAt: now,
        })
        .where(and(eq(specialistInvitations.id, invitationId), eq(specialistInvitations.status, current.status)))
        .returning();
      return updated ? { kind: "ok" as const, invitation: updated } : { kind: "conflict" as const, status: current.status };
    });

    if (result.kind === "not_found") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (result.kind === "conflict") {
      return NextResponse.json({
        error: "INVITATION_STATE_CONFLICT",
        message: "وضعیت این دعوت تغییر کرده است",
        data: { status: result.status },
      }, { status: 409 });
    }
    return NextResponse.json({
      success: true,
      data: {
        id: result.invitation.id,
        status: result.invitation.status,
        respondedAt: result.invitation.respondedAt?.toISOString() ?? null,
        updatedAt: result.invitation.updatedAt.toISOString(),
      },
    }, { headers: privateHeaders });
  });
}
