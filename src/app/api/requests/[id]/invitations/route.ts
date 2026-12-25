import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { randomBytes } from "crypto";
import { db } from "@/db";
import { requests, specialistInvitations, specialistProfiles, users } from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { createNotification } from "../../../_lib/notify";

const privateHeaders = { "Cache-Control": "private, no-store" };
const OPEN_STATUSES = ["waiting_for_offers", "offers_received"] as const;

function serializeInvitation(row: typeof specialistInvitations.$inferSelect) {
  return {
    id: row.id,
    requestId: row.requestId,
    specialistId: row.specialistId,
    specialistUserId: row.specialistUserId,
    status: row.status,
    note: row.note,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

type Params = { params: Promise<{ id: string }> };

// ─── POST: invite specialists to offer on this request ────────────────────
// Channel B of the v2 marketplace: the customer targets specific specialists
// (from specialist search) without changing the downstream workflow. An
// invitation is not a contract and creates no financial obligation — the
// invited specialist must still submit a real offer and the customer accept
// it through the unified acceptance endpoint.
export async function POST(req: NextRequest, { params }: Params) {
  return withCallerUser(req, async (auth) => {
    const { id: requestId } = await params;
    const role = auth.callerUser.user.role;
    const isStaff = role === "admin" || role === "super_admin";
    if (role !== "client" && !isStaff) {
      return NextResponse.json({ error: "FORBIDDEN", message: "فقط مشتری می‌تواند متخصص دعوت کند" }, { status: 403 });
    }

    let body: { specialistIds?: unknown; note?: unknown; expiresAt?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }

    const rawIds = Array.isArray(body.specialistIds)
      ? body.specialistIds.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim())
      : [];
    const specialistIds = [...new Set(rawIds)];
    if (specialistIds.length === 0 || specialistIds.length > 20) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "حداقل یک و حداکثر ۲۰ متخصص برای دعوت انتخاب کنید" }, { status: 400 });
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;
    let expiresAt: Date | null = null;
    if (typeof body.expiresAt === "string" && body.expiresAt.trim()) {
      const parsed = new Date(body.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: "VALIDATION_ERROR", message: "تاریخ انقضای دعوت معتبر نیست" }, { status: 400 });
      }
      expiresAt = parsed;
    }

    // Target eligibility: existing specialist profiles whose user account is
    // active, not suspended and not deleted. Full offer capability is
    // re-checked server-side when the specialist actually submits an offer.
    const targets = await db
      .select({ id: specialistProfiles.id, userId: specialistProfiles.userId })
      .from(specialistProfiles)
      .innerJoin(users, eq(users.id, specialistProfiles.userId))
      .where(and(
        inArray(specialistProfiles.id, specialistIds),
        eq(users.role, "specialist"),
        eq(users.isActive, true),
      ));
    const eligible = new Map(targets.map((t) => [t.id, t.userId]));
    // Suspended/deleted accounts are filtered by RLS + the checks below.
    const accountRows = targets.length
      ? await db.select({ id: users.id, suspendedAt: users.suspendedAt, deletedAt: users.deletedAt })
          .from(users).where(inArray(users.id, targets.map((t) => t.userId)))
      : [];
    const blockedAccounts = new Set(
      accountRows.filter((u) => u.suspendedAt || u.deletedAt).map((u) => u.id),
    );
    const invalidIds = specialistIds.filter((sid) => !eligible.has(sid) || blockedAccounts.has(eligible.get(sid)!));
    if (invalidIds.length > 0) {
      return NextResponse.json({
        error: "VALIDATION_ERROR",
        message: "برخی متخصصان انتخاب‌شده در دسترس نیستند",
        data: { invalidSpecialistIds: invalidIds },
      }, { status: 400 });
    }

    const result = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
      const [request] = await tx
        .select({ id: requests.id, userId: requests.userId, status: requests.status, visibility: requests.visibility, expiresAt: requests.expiresAt })
        .from(requests)
        .where(eq(requests.id, requestId))
        .for("update")
        .limit(1);
      if (!request) return { kind: "not_found" as const };
      if (!isStaff && request.userId !== auth.callerUser.user.id) return { kind: "not_found" as const };
      if (!(OPEN_STATUSES as readonly string[]).includes(request.status)) return { kind: "request_not_open" as const };

      const existing = await tx
        .select({ specialistId: specialistInvitations.specialistId, status: specialistInvitations.status })
        .from(specialistInvitations)
        .where(and(
          eq(specialistInvitations.requestId, requestId),
          inArray(specialistInvitations.specialistId, specialistIds),
          inArray(specialistInvitations.status, ["pending", "viewed"]),
        ));
      const alreadyInvited = new Set(existing.map((e) => e.specialistId));

      const created: Array<typeof specialistInvitations.$inferSelect> = [];
      const skipped: string[] = [];
      for (const specialistId of specialistIds) {
        if (alreadyInvited.has(specialistId)) {
          skipped.push(specialistId);
          continue;
        }
        const [row] = await tx.insert(specialistInvitations).values({
          id: `inv_${Date.now()}_${randomBytes(6).toString("hex")}`,
          requestId,
          customerUserId: request.userId,
          specialistId,
          specialistUserId: eligible.get(specialistId)!,
          status: "pending",
          note,
          expiresAt: expiresAt ?? request.expiresAt ?? null,
        }).onConflictDoNothing().returning();
        if (row) created.push(row);
        else skipped.push(specialistId);
      }

      // A formerly public request with targeted invitations becomes "mixed";
      // an invite-only request stays invite-only. Visibility itself never
      // loosens here.
      if (created.length > 0 && request.visibility === "public") {
        await tx.update(requests)
          .set({ sourceChannel: "mixed_marketplace", updatedAt: new Date() })
          .where(eq(requests.id, requestId));
      }

      return { kind: "ok" as const, created, skipped };
    });

    if (result.kind === "not_found") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (result.kind === "request_not_open") {
      return NextResponse.json({ error: "REQUEST_NOT_OPEN", message: "دعوت فقط برای درخواست‌های باز امکان‌پذیر است" }, { status: 409 });
    }

    for (const invitation of result.created) {
      await createNotification({
        userId: invitation.specialistUserId,
        actorUserId: auth.callerUser.user.id,
        operation: "offer_event",
        type: "offer",
        title: "دعوت به ارائه پیشنهاد",
        body: "مشتری شما را برای ارائه پیشنهاد روی یک درخواست دعوت کرده است.",
        link: "/specialist/invitations",
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        invitations: result.created.map(serializeInvitation),
        skippedSpecialistIds: result.skipped,
      },
    }, { status: 201, headers: privateHeaders });
  });
}

// ─── GET: invitations sent for this request (owner/staff) ─────────────────
export async function GET(req: NextRequest, { params }: Params) {
  return withCallerUser(req, async (auth) => {
    const { id: requestId } = await params;
    const role = auth.callerUser.user.role;
    const isStaff = role === "admin" || role === "super_admin";
    const [request] = await db.select({ userId: requests.userId }).from(requests)
      .where(eq(requests.id, requestId)).limit(1);
    if (!request || (!isStaff && request.userId !== auth.callerUser.user.id)) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    const rows = await db
      .select({
        invitation: specialistInvitations,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(specialistInvitations)
      .innerJoin(specialistProfiles, eq(specialistProfiles.id, specialistInvitations.specialistId))
      .innerJoin(users, eq(users.id, specialistProfiles.userId))
      .where(eq(specialistInvitations.requestId, requestId))
      .orderBy(desc(specialistInvitations.createdAt));
    return NextResponse.json({
      success: true,
      data: rows.map(({ invitation, firstName, lastName }) => ({
        ...serializeInvitation(invitation),
        specialistName: `${firstName ?? ""} ${lastName ?? ""}`.trim() || "متخصص",
      })),
    }, { headers: privateHeaders });
  });
}

// ─── PATCH: withdraw a pending invitation ─────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  return withCallerUser(req, async (auth) => {
    const { id: requestId } = await params;
    const role = auth.callerUser.user.role;
    const isStaff = role === "admin" || role === "super_admin";
    if (role !== "client" && !isStaff) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    let body: { invitationId?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }
    const invitationId = typeof body.invitationId === "string" ? body.invitationId.trim() : "";
    if (!invitationId) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });

    const result = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
      const [request] = await tx.select({ userId: requests.userId }).from(requests)
        .where(eq(requests.id, requestId)).limit(1);
      if (!request) return { kind: "not_found" as const };
      if (!isStaff && request.userId !== auth.callerUser.user.id) return { kind: "not_found" as const };
      const [updated] = await tx.update(specialistInvitations)
        .set({ status: "withdrawn", updatedAt: new Date() })
        .where(and(
          eq(specialistInvitations.id, invitationId),
          eq(specialistInvitations.requestId, requestId),
          inArray(specialistInvitations.status, ["pending", "viewed"]),
        ))
        .returning();
      if (updated) return { kind: "ok" as const, invitation: updated };
      const [existing] = await tx.select().from(specialistInvitations)
        .where(eq(specialistInvitations.id, invitationId)).limit(1);
      return existing ? { kind: "conflict" as const } : { kind: "not_found" as const };
    });

    if (result.kind === "not_found") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (result.kind === "conflict") {
      return NextResponse.json({ error: "INVITATION_NOT_WITHDRAWABLE", message: "این دعوت دیگر قابل پس‌گرفتن نیست" }, { status: 409 });
    }
    return NextResponse.json({ success: true, data: serializeInvitation(result.invitation) }, { headers: privateHeaders });
  });
}
