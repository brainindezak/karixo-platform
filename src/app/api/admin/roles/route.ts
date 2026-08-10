import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../_lib/authorization";
import { logAdminAction, clientIp } from "../../_lib/audit";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { roles, permissions, rolePermissions } from "@/db/schema";
import { RBAC_DEFAULT_PERMISSIONS, RBAC_DEFAULT_ROLES } from "@/db/rbacSeed";

async function bootstrapIfEmpty() {
  const existing = await db.select({ id: roles.id }).from(roles).limit(1);
  if (existing.length > 0) return;

  const permRows = await db
    .insert(permissions)
    .values(RBAC_DEFAULT_PERMISSIONS)
    .onConflictDoNothing()
    .returning({ id: permissions.id, key: permissions.key });

  const permIdByKey = new Map(permRows.map((p) => [p.key, p.id]));

  for (const seed of RBAC_DEFAULT_ROLES) {
    const [role] = await db
      .insert(roles)
      .values({ key: seed.key, name: seed.name, description: seed.description, isSystem: seed.isSystem })
      .onConflictDoNothing()
      .returning({ id: roles.id });

    if (role) {
      const links = seed.permissionKeys
        .map((k) => permIdByKey.get(k))
        .filter(Boolean)
        .map((permissionId) => ({ roleId: role.id, permissionId: permissionId as string }));
      if (links.length) await db.insert(rolePermissions).values(links).onConflictDoNothing();
    }
  }
}

export async function GET(req: NextRequest, ) {
  const auth = await requireStaffAccess(req, "staff.roles.manage");
  if (!auth.ok) return auth.res;

  await bootstrapIfEmpty();

  const allRoles = await db.select().from(roles).orderBy(roles.createdAt);
  const allLinks = await db
    .select({ roleId: rolePermissions.roleId, permissionKey: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id));

  const result = allRoles.map((role) => ({
    ...role,
    permissionKeys: allLinks.filter((l) => l.roleId === role.id).map((l) => l.permissionKey),
  }));

  return NextResponse.json({ success: true, data: result });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAccess(req, "staff.roles.manage");
  if (!auth.ok) return auth.res;

  await bootstrapIfEmpty();
  try {
    const { name, description, permissionKeys = [], sourceRoleId } = await req.json();

    if (!name || String(name).trim().length < 2) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "نام نقش الزامی است" },
        { status: 400 }
      );
    }

    const key = `custom_${Date.now()}`;
    const [role] = await db
      .insert(roles)
      .values({
        key,
        name: String(name).trim(),
        description: description ? String(description) : null,
        isSystem: false,
        sourceRoleId: sourceRoleId || null,
      })
      .returning();

    // If duplicating, inherit the source's permissions, then override with provided ones if any.
    let finalKeys = Array.isArray(permissionKeys) ? permissionKeys : [];
    if (finalKeys.length === 0 && sourceRoleId) {
      const sourceLinks = await db
        .select({ permissionKey: permissions.key })
        .from(rolePermissions)
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(eq(rolePermissions.roleId, sourceRoleId));
      finalKeys = sourceLinks.map((l) => l.permissionKey);
    }

    if (finalKeys.length) {
      const permRows = await db.select().from(permissions);
      const links = finalKeys
        .map((k: string) => permRows.find((p) => p.key === k)?.id)
        .filter(Boolean)
        .map((permissionId) => ({ roleId: role.id, permissionId: permissionId as string }));
      if (links.length) await db.insert(rolePermissions).values(links).onConflictDoNothing();
    }

    void logAdminAction({
      actorId: auth.ctx.user.id,
      actorName: `${auth.ctx.user.firstName ?? ""} ${auth.ctx.user.lastName ?? ""}`.trim(),
      roleName: auth.ctx.user.role,
      action: "role_create",
      module: "staff",
      entityType: "role",
      entityId: role.id,
      ip: clientIp(req),
    });

    return NextResponse.json({
      success: true,
      message: sourceRoleId ? "کپی نقش ایجاد شد" : "نقش جدید ایجاد شد",
      data: role,
    });
  } catch (err) {
    void logAdminAction({
      actorId: auth.ctx.user.id,
      actorName: `${auth.ctx.user.firstName ?? ""} ${auth.ctx.user.lastName ?? ""}`.trim(),
      roleName: auth.ctx.user.role,
      action: "role_create_failed",
      module: "staff",
      entityType: "role",
      ip: clientIp(req),
      metadata: { error: err instanceof Error ? err.message : "unknown" },
      result: "failed",
    });
    return NextResponse.json(
      { error: "ROLE_ERROR", message: err instanceof Error ? err.message : "خطا در ایجاد نقش" },
      { status: 500 }
    );
  }
}
