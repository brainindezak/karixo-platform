import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../../_lib/authorization";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { roles, permissions, rolePermissions } from "@/db/schema";
import { isUuid } from "@/core/validation/identifiers";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "staff.roles.manage");
  if (!auth.ok) return auth.res;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "نقش یافت نشد" }, { status: 404 });
  }
  try {
    const body = await req.json();

    const [existing] = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
    if (!existing) {
      return NextResponse.json({ error: "NOT_FOUND", message: "نقش یافت نشد" }, { status: 404 });
    }

    const updates: Partial<typeof roles.$inferInsert> = {};
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
    if (typeof body.description === "string") updates.description = body.description;
    if (typeof body.isActive === "boolean") updates.isActive = body.isActive;
    updates.updatedAt = new Date();

    await db.update(roles).set(updates).where(eq(roles.id, id));

    // Re-assign permissions if provided (full replacement).
    if (Array.isArray(body.permissionKeys)) {
      await db.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
      const permRows = await db.select().from(permissions);
      const links = body.permissionKeys
        .map((k: string) => permRows.find((p) => p.key === k)?.id)
        .filter(Boolean)
        .map((permissionId: string | undefined) => ({
          roleId: id,
          permissionId: permissionId as string,
        }));
      if (links.length) await db.insert(rolePermissions).values(links);
    }

    return NextResponse.json({ success: true, message: "نقش به‌روزرسانی شد" });
  } catch {
    return NextResponse.json({ error: "ROLE_ERROR", message: "خطا در به‌روزرسانی نقش" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "staff.roles.manage");
  if (!auth.ok) return auth.res;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "نقش یافت نشد" }, { status: 404 });
  }

  const [existing] = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "NOT_FOUND", message: "نقش یافت نشد" }, { status: 404 });
  }
  if (existing.isSystem) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "نقش‌های سیستمی قابل حذف نیستند" },
      { status: 403 }
    );
  }

  await db.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
  await db.delete(roles).where(eq(roles.id, id));

  return NextResponse.json({ success: true, message: "نقش حذف شد" });
}
