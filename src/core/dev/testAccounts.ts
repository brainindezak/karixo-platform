// ─── KARIXO DEV TEST ACCOUNTS ──────────────────────────────────────────────
// Canonical mock identities for every platform + staff role. Used by:
//   - /api/auth/otp/verify and /api/auth/session (mock authentication)
//   - /api/auth/dev-login (dev-only, OTP-less login)
//   - <DevQuickLoginPanel /> (developer UI on the login screen)
//
// This module contains no React/Node-only imports so it can be safely
// shared between client components and server route handlers.
import type { Role } from "@/core/auth/rbac";

export interface TestAccount {
  id: string;
  role: Role;
  roleLabel: string;
  phone: string;
  otp: string;
  firstName: string;
  lastName: string;
  emoji: string;
  redirectPath: string;
}

export const TEST_ACCOUNTS: TestAccount[] = [
  {
    id: "usr_client_1",
    role: "client",
    roleLabel: "مشتری",
    phone: "09123456789",
    otp: "123456",
    firstName: "علی",
    lastName: "محمدی",
    emoji: "🧑",
    redirectPath: "/client/dashboard",
  },
  {
    id: "usr_specialist_1",
    role: "specialist",
    roleLabel: "متخصص",
    phone: "09123456780",
    otp: "123456",
    firstName: "حسین",
    lastName: "رضایی",
    emoji: "🛠️",
    redirectPath: "/specialist/dashboard",
  },
  {
    id: "usr_spc_2",
    role: "specialist",
    roleLabel: "متخصص",
    phone: "09120000002",
    otp: "123456",
    firstName: "مهدی",
    lastName: "کریمی",
    emoji: "🧹",
    redirectPath: "/specialist/dashboard",
  },
  {
    id: "usr_spc_4",
    role: "specialist",
    roleLabel: "متخصص",
    phone: "09120000004",
    otp: "123456",
    firstName: "امیر",
    lastName: "حسینی",
    emoji: "📱",
    redirectPath: "/specialist/dashboard",
  },
  {
    id: "usr_spc_5",
    role: "specialist",
    roleLabel: "متخصص",
    phone: "09120000005",
    otp: "123456",
    firstName: "سعید",
    lastName: "مرادی",
    emoji: "🎨",
    redirectPath: "/specialist/dashboard",
  },
  {
    id: "usr_support_1",
    role: "support_agent",
    roleLabel: "پشتیبان",
    phone: "09123456782",
    otp: "123456",
    firstName: "علی",
    lastName: "توکلی",
    emoji: "🎧",
    redirectPath: "/support/desk",
  },
  {
    id: "usr_finance_1",
    role: "financial_manager",
    roleLabel: "مدیر مالی",
    phone: "09123456783",
    otp: "123456",
    firstName: "نسترن",
    lastName: "قاسمی",
    emoji: "💰",
    redirectPath: "/finance",
  },
  {
    id: "usr_moderator_1",
    role: "moderator",
    roleLabel: "ناظر",
    phone: "09123456784",
    otp: "123456",
    firstName: "محمد",
    lastName: "صالحی",
    emoji: "🔎",
    redirectPath: "/moderator",
  },
  {
    id: "usr_admin_1",
    role: "admin",
    roleLabel: "مدیر",
    phone: "09123456781",
    otp: "123456",
    firstName: "مدیر",
    lastName: "سیستم",
    emoji: "⚙️",
    redirectPath: "/admin/dashboard",
  },
  {
    id: "usr_superadmin_1",
    role: "super_admin",
    roleLabel: "مدیر ارشد",
    phone: "09123456785",
    otp: "123456",
    firstName: "مدیر",
    lastName: "ارشد",
    emoji: "👑",
    redirectPath: "/super-admin",
  },
];

export function findTestAccountByPhone(phone: string): TestAccount | undefined {
  const cleaned = phone.replace(/[\s\-()]+/g, "");
  return TEST_ACCOUNTS.find((a) => a.phone === cleaned);
}

export function resolveRedirectPath(role: Role): string {
  return TEST_ACCOUNTS.find((a) => a.role === role)?.redirectPath || "/client/dashboard";
}
