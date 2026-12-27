import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { requireStaffAccess } from "../../_lib/authorization";
import { requireRecentStepUp } from "../../_lib/step-up";
import { logAdminAction, clientIp } from "../../_lib/audit";

// ─── ADMIN SYSTEM SETTINGS (system_settings) ────────────────────────────────
// Truthful surface over the `system_settings` key/value table. Most seeded
// keys (platform.*, commission.default_percentage, payment.*, chat.enabled…)
// are REFERENCE values: runtime rates derive from the versioned fee policies
// and the feature-flag registry (core/finance/platformRates), so editing a
// row here must NOT pretend to change live behavior. The admin settings page
// therefore renders those keys read-only and routes operators to the real
// control planes (fee policies, feature flags).
//
// Exactly two keys are read from this table at runtime by the booking flows
// and are safely editable here:
//   • booking.auto_release_hours        — escrow auto-release safety window
//   • booking.max_active_per_customer   — anti-abuse cap on active bookings
// Absent rows mean "use the built-in default" (24h / reliability-based cap),
// which the consumers already implement; this endpoint upserts explicitly.

const EDITABLE_KEYS = {
  "booking.auto_release_hours": {
    label: "پنجره آزادسازی خودکار وجه پس از تحویل خدمت (ساعت)",
    min: 1,
    max: 168,
    fallback: 24,
  },
  "booking.max_active_per_customer": {
    label: "حداکثر رزرو فعال همزمان برای هر کارفرما",
    min: 1,
    max: 50,
    fallback: null,
  },
} as const;

type EditableKey = keyof typeof EDITABLE_KEYS;

const privateHeaders = { "Cache-Control": "private, no-store" };

function json(data: unknown, status = 200) {
  return NextResponse.json({ success: true, data }, { status, headers: privateHeaders });
}

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "system.settings.manage");
  if (!staff.ok) return staff.res;

  const rows = await db.select().from(systemSettings).orderBy(systemSettings.key);

  const effective = Object.entries(EDITABLE_KEYS).map(([key, meta]) => {
    const row = rows.find((r) => r.key === key);
    const stored = row ? Number(row.value) : Number.NaN;
    return {
      key,
      label: meta.label,
      min: meta.min,
      max: meta.max,
      fallback: meta.fallback,
      storedValue: row && Number.isFinite(stored) ? stored : null,
      effectiveValue: Number.isFinite(stored) ? stored : meta.fallback,
      updatedAt: row?.updatedAt?.toISOString() ?? null,
    };
  });

  return json({
    rows: rows.map((r) => ({
      key: r.key,
      value: r.value,
      description: r.description,
      category: r.category,
      editable: r.key in EDITABLE_KEYS,
      updatedAt: r.updatedAt?.toISOString() ?? null,
    })),
    effective,
  });
}

export async function PUT(req: NextRequest) {
  const staff = await requireStaffAccess(req, "system.settings.manage");
  if (!staff.ok) return staff.res;

  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  let body: { key?: unknown; value?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "بدنه درخواست معتبر نیست" },
      { status: 400 },
    );
  }

  const key = typeof body.key === "string" ? body.key : "";
  const meta = EDITABLE_KEYS[key as EditableKey] as
    | (typeof EDITABLE_KEYS)[EditableKey]
    | undefined;
  if (!meta) {
    return NextResponse.json(
      {
        error: "KEY_NOT_EDITABLE",
        message: "این کلید از اینجا قابل تغییر نیست؛ تنظیمات مرتبط در مسیر کنترل واقعی آن انجام می‌شود",
      },
      { status: 400 },
    );
  }

  const value = Number(body.value);
  if (!Number.isInteger(value) || value < meta.min || value > meta.max) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: `مقدار «${meta.label}» باید عدد صحیح بین ${meta.min} تا ${meta.max} باشد`,
      },
      { status: 400 },
    );
  }

  const actorId = staff.ctx.user.id;
  const before = await runWithRlsUserIdentity({ kind: "user", subject: actorId }, async () => {
    const [existing] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .limit(1);

    await db
      .insert(systemSettings)
      .values({
        key,
        value,
        description: meta.label,
        category: "booking",
        updatedBy: actorId,
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: { value, updatedBy: actorId, updatedAt: new Date() },
      });

    return existing ? existing.value : null;
  });

  await logAdminAction({
    actorId,
    actorName: `${staff.ctx.user.firstName ?? ""} ${staff.ctx.user.lastName ?? ""}`.trim() || actorId,
    roleName: staff.ctx.user.role,
    action: "system_setting.update",
    module: "system",
    entityType: "system_setting",
    entityId: key,
    ip: clientIp(req),
    metadata: { before, after: value },
  });

  return json({ key, value });
}
