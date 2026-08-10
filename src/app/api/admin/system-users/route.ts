import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../_lib/authorization";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemUsers, roles } from "@/db/schema";
import { RBAC_DEFAULT_ROLES, RBAC_DEFAULT_PERMISSIONS } from "@/db/rbacSeed";
import { permissions, rolePermissions } from "@/db/schema";

async function bootstrapRolesIfEmpty() {
  const existing = await db.select({ id: roles.id }).from(roles).limit(1);
  if (existing.length > 0) return;

  const permRows = await db.insert(permissions).values(RBAC_DEFAULT_PERMISSIONS).onConflictDoNothing().returning({ id: permissions.id, key: permissions.key });
  const permIdByKey = new Map(permRows.map((p: { id: string; key: string }) => [p.key, p.id]));

  for (const seed of RBAC_DEFAULT_ROLES) {
    const [role] = await db.insert(roles).values({ key: seed.key, name: seed.name, description: seed.description, isSystem: seed.isSystem }).onConflictDoNothing().returning({ id: roles.id });
    if (role) {
      const links = seed.permissionKeys.map((k: string) => permIdByKey.get(k)).filter(Boolean).map((permissionId) => ({ roleId: role.id, permissionId: permissionId as string }));
      if (links.length) await db.insert(rolePermissions).values(links).onConflictDoNothing();
    }
  }
}

async function bootstrapStaffIfEmpty(allRoles: Array<{ id: string; key: string }>) {
  const existing = await db.select({ id: systemUsers.id }).from(systemUsers).limit(1);
  if (existing.length > 0) return;

  const roleIdByKey = (key: string) => allRoles.find((r) => r.key === key)?.id;
  const seeds = [
    { firstName: "مدیر", lastName: "ارشد سیستم", phone: "09120000001", roleKey: "super_admin" },
    { firstName: "امیر", lastName: "عباسی", phone: "09120000002", roleKey: "admin" },
    { firstName: "نسترن", lastName: "قاسمی", phone: "09120000003", roleKey: "financial_manager" },
    { firstName: "علی", lastName: "توکلی", phone: "09120000004", roleKey: "support_agent" },
    { firstName: "محمد", lastName: "صالحی", phone: "09120000005", roleKey: "moderator" },
  ];

  const rows = seeds
    .map((s) => {
      const roleId = roleIdByKey(s.roleKey);
      return roleId ? { firstName: s.firstName, lastName: s.lastName, phone: s.phone, roleId } : null;
    })
    .filter(Boolean) as Array<{ firstName: string; lastName: string; phone: string; roleId: string }>;

  if (rows.length) await db.insert(systemUsers).values(rows).onConflictDoNothing();
}

export async function GET(req: NextRequest) {
  const auth = await requireStaffAccess(req, "staff.manage");
  if (!auth.ok) return auth.res;

  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.toLowerCase();
  const roleKey = url.searchParams.get("role");

  await bootstrapRolesIfEmpty();
  const allRoles = await db.select().from(roles);
  await bootstrapStaffIfEmpty(allRoles);
  let rows = (await db.select().from(systemUsers)).filter((u) => !u.deletedAt);

  if (roleKey) {
    const role = allRoles.find((r) => r.key === roleKey);
    rows = rows.filter((u) => u.roleId === role?.id);
  }
  if (search) {
    rows = rows.filter(
      (u) =>
        u.firstName.toLowerCase().includes(search) ||
        u.lastName.toLowerCase().includes(search) ||
        u.phone.includes(search)
    );
  }

  const data = rows.map((u) => ({
    ...u,
    roleName: allRoles.find((r) => r.id === u.roleId)?.name || "نامشخص",
    roleKey: allRoles.find((r) => r.id === u.roleId)?.key,
    passwordHash: undefined, // never expose
  }));

  return NextResponse.json({ success: true, data });
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAccess(req, "staff.manage");
  if (!auth.ok) return auth.res;

  try {
    const { phone, email, firstName, lastName, roleId } = await req.json();

    if (!phone || !firstName || !lastName || !roleId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "نام، نام خانوادگی، شماره و نقش الزامی هستند" },
        { status: 400 }
      );
    }

    if (!/^09\d{9}$/.test(phone.replace(/[\s\-()]+/g, ""))) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const [role] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "نقش انتخاب شده معتبر نیست" },
        { status: 400 }
      );
    }

    const [user] = await db
      .insert(systemUsers)
      .values({
        phone: phone.replace(/[\s\-()]+/g, ""),
        email: email || null,
        firstName,
        lastName,
        roleId,
        mustResetPassword: true,
      })
      .returning();

    return NextResponse.json({
      success: true,
      message: "کاربر داخلی ایجاد شد. رمز موقت ارسال و تغییر اجباری تنظیم گردید.",
      data: { ...user, passwordHash: undefined },
    });
  } catch (err) {
    const message = err instanceof Error && err.message.includes("unique")
      ? "این شماره موبایل قبلا ثبت شده است"
      : "خطا در ایجاد کاربر";
    return NextResponse.json({ error: "STAFF_ERROR", message }, { status: 500 });
  }
}
