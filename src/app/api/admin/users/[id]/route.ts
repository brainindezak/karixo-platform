import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../../_lib/authorization";
import type { Role } from "@/core/auth/rbac";

interface AdminUser {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  role: Role;
  isActive: boolean;
  isVerified: boolean;
  registeredAt: string;
  totalRequests: number;
  totalSpent: number;
  lastLoginAt: string;
}

const USERS: Record<string, AdminUser> = {
  usr_client_1: {
    id: "usr_client_1",
    phone: "09123456789",
    firstName: "علی",
    lastName: "محمدی",
    role: "client",
    isActive: true,
    isVerified: true,
    registeredAt: "1404/01/15",
    totalRequests: 12,
    totalSpent: 4500000,
    lastLoginAt: new Date(Date.now() - 3600000).toISOString(),
  },
  usr_specialist_1: {
    id: "usr_specialist_1",
    phone: "09123456780",
    firstName: "حسین",
    lastName: "رضایی",
    role: "specialist",
    isActive: true,
    isVerified: true,
    registeredAt: "1404/01/10",
    totalRequests: 0,
    totalSpent: 0,
    lastLoginAt: new Date(Date.now() - 7200000).toISOString(),
  },
  usr_admin_1: {
    id: "usr_admin_1",
    phone: "09123456781",
    firstName: "مدیر",
    lastName: "سیستم",
    role: "admin",
    isActive: true,
    isVerified: true,
    registeredAt: "1404/01/01",
    totalRequests: 0,
    totalSpent: 0,
    lastLoginAt: new Date(Date.now() - 1800000).toISOString(),
  },
  usr_client_2: {
    id: "usr_client_2",
    phone: "09356789012",
    firstName: "مریم",
    lastName: "حسینی",
    role: "client",
    isActive: true,
    isVerified: true,
    registeredAt: "1404/02/01",
    totalRequests: 5,
    totalSpent: 1850000,
    lastLoginAt: new Date(Date.now() - 86400000).toISOString(),
  },
  usr_specialist_2: {
    id: "usr_specialist_2",
    phone: "09367890123",
    firstName: "سارا",
    lastName: "احمدی",
    role: "specialist",
    isActive: true,
    isVerified: false,
    registeredAt: "1404/02/05",
    totalRequests: 0,
    totalSpent: 0,
    lastLoginAt: new Date(Date.now() - 43200000).toISOString(),
  },
  usr_client_3: {
    id: "usr_client_3",
    phone: "09189012345",
    firstName: "رضا",
    lastName: "کریمی",
    role: "client",
    isActive: false,
    isVerified: true,
    registeredAt: "1403/12/20",
    totalRequests: 3,
    totalSpent: 720000,
    lastLoginAt: new Date(Date.now() - 2592000000).toISOString(),
  },
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "admin.users.view");
  if (!auth.ok) return auth.res;

  const { id } = await params;
  const user = USERS[id];
  if (!user) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کاربر یافت نشد" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: user });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(req, "admin.users.view");
  if (!auth.ok) return auth.res;

  const { id } = await params;
  const body = await req.json();
  const user = USERS[id];

  if (!user) {
    return NextResponse.json({ error: "NOT_FOUND", message: "کاربر یافت نشد" }, { status: 404 });
  }

  if (typeof body.role === "string") user.role = body.role as Role;
  if (typeof body.isActive === "boolean") user.isActive = body.isActive;
  if (typeof body.isVerified === "boolean") user.isVerified = body.isVerified;

  return NextResponse.json({
    success: true,
    message: "اطلاعات کاربر به‌روزرسانی شد",
    data: user,
  });
}
