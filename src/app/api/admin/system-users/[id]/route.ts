import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../../_lib/authorization";
import { requireRecentStepUp } from "../../../_lib/step-up";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemUsers, roles } from "@/db/schema";
import { recordAudit, resolveActor } from "@/core/services/auditService";
import { isUuid } from "@/core/validation/identifiers";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "staff.manage");
  if (!auth.ok) return auth.res;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کاربر سیستمی یافت نشد" }, { status: 404 });
  }
  const [user] = await db.select().from(systemUsers).where(eq(systemUsers.id, id)).limit(1);

  if (!user) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کارمند یافت نشد" }, { status: 404 });
  }

  const [role] = await db.select().from(roles).where(eq(roles.id, user.roleId)).limit(1);

  return NextResponse.json({
    success: true,
    data: { ...user, passwordHash: undefined, roleName: role?.name, roleKey: role?.key },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "staff.manage");
  if (!auth.ok) return auth.res;
  const stepUp = await requireRecentStepUp(req, auth.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کاربر سیستمی یافت نشد" }, { status: 404 });
  }
  const actor = resolveActor(req.headers);

  try {
    const body = await req.json();

    const [existing] = await db.select().from(systemUsers).where(eq(systemUsers.id, id)).limit(1);
    if (!existing) {
      return NextResponse.json({ error: "NOT_FOUND", message: "کارمند یافت نشد" }, { status: 404 });
    }

    const staffName = `${existing.firstName} ${existing.lastName}`;
    const updates: Partial<typeof systemUsers.$inferInsert> = { updatedAt: new Date() };
    const messages: string[] = [];
    const auditActions: string[] = [];

    if (typeof body.firstName === "string" && body.firstName.trim()) updates.firstName = body.firstName.trim();
    if (typeof body.lastName === "string" && body.lastName.trim()) updates.lastName = body.lastName.trim();
    if (typeof body.email === "string") updates.email = body.email || null;

    if (typeof body.roleId === "string" && body.roleId) {
      updates.roleId = body.roleId;
      const [newRole] = await db.select().from(roles).where(eq(roles.id, body.roleId)).limit(1);
      messages.push("نقش کاربر تغییر کرد");
      auditActions.push(`تغییر نقش «${staffName}» به «${newRole?.name ?? "نامشخص"}»`);
    }

    // Activate / deactivate
    if (body.isActive === false) {
      updates.isActive = false;
      updates.status = "inactive";
      messages.push("کاربر غیرفعال شد");
      auditActions.push(`غیرفعال‌سازی کارمند «${staffName}»`);
    } else if (body.isActive === true) {
      updates.isActive = true;
      updates.status = "active";
      updates.suspendedAt = null;
      updates.suspendedReason = null;
      messages.push("کاربر فعال شد");
      auditActions.push(`فعال‌سازی کارمند «${staffName}»`);
    }

    // Suspend (temporary, with reason) / lift suspension
    if (body.suspend === true) {
      updates.status = "suspended";
      updates.isActive = false;
      updates.suspendedAt = new Date();
      updates.suspendedReason = typeof body.reason === "string" ? body.reason : null;
      updates.forcedLogoutAt = new Date();
      messages.push("کاربر تعلیق شد");
      auditActions.push(`تعلیق کارمند «${staffName}»${body.reason ? ` — دلیل: ${body.reason}` : ""}`);
    } else if (body.suspend === false) {
      updates.status = "active";
      updates.isActive = true;
      updates.suspendedAt = null;
      updates.suspendedReason = null;
      messages.push("تعلیق برداشته شد");
      auditActions.push(`رفع تعلیق کارمند «${staffName}»`);
    }

    if (body.resetPassword === true) {
      updates.mustResetPassword = true;
      updates.forcedLogoutAt = new Date();
      messages.push("رمز عبور ریست و نشست‌های فعال خاتمه یافت");
      auditActions.push(`ریست رمز عبور کارمند «${staffName}»`);
    }

    if (body.forceLogout === true) {
      updates.forcedLogoutAt = new Date();
      messages.push("کاربر از همه دستگاه‌ها خارج شد");
      auditActions.push(`خروج اجباری کارمند «${staffName}» از تمام دستگاه‌ها`);
    }

    await db.update(systemUsers).set(updates).where(eq(systemUsers.id, id));

    if (auditActions.length === 0) auditActions.push(`ویرایش اطلاعات کارمند «${staffName}»`);
    for (const action of auditActions) {
      await recordAudit({
        userName: actor.userName,
        roleName: actor.roleName,
        action,
        module: "staff",
        systemUserId: id,
        headers: req.headers,
      });
    }

    return NextResponse.json({
      success: true,
      message: messages.length ? messages.join("، ") : "اطلاعات کارمند به‌روزرسانی شد",
    });
  } catch {
    await recordAudit({
      userName: actor.userName,
      roleName: actor.roleName,
      action: "تلاش ناموفق برای ویرایش کارمند",
      module: "staff",
      result: "failure",
      systemUserId: id,
      headers: req.headers,
    });
    return NextResponse.json({ error: "STAFF_ERROR", message: "خطا در به‌روزرسانی کارمند" }, { status: 500 });
  }
}

/** Soft delete — preserves audit history while removing the staff member. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "staff.manage");
  if (!auth.ok) return auth.res;
  const stepUp = await requireRecentStepUp(req, auth.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کاربر سیستمی یافت نشد" }, { status: 404 });
  }
  const actor = resolveActor(req.headers);

  const [existing] = await db.select().from(systemUsers).where(eq(systemUsers.id, id)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کارمند یافت نشد" }, { status: 404 });
  }

  const [role] = await db.select().from(roles).where(eq(roles.id, existing.roleId)).limit(1);
  if (role?.key === "super_admin") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "حذف مدیر ارشد مجاز نیست" },
      { status: 403 }
    );
  }

  await db
    .update(systemUsers)
    .set({
      deletedAt: new Date(),
      isActive: false,
      status: "deleted",
      forcedLogoutAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(systemUsers.id, id));

  await recordAudit({
    userName: actor.userName,
    roleName: actor.roleName,
    action: `حذف کارمند «${existing.firstName} ${existing.lastName}»`,
    module: "staff",
    systemUserId: id,
    headers: req.headers,
  });

  return NextResponse.json({ success: true, message: "کارمند حذف شد" });
}
