// ─── KARIXO DEV TEST ACCOUNTS ──────────────────────────────────────────────
// Single Source of Truth for Development Test Accounts (Preview/Development only)
// Used by:
//   - /api/auth/dev-login (dev-only, OTP-less login, gated by DEV_TOOLS_ENABLED)
//   - <DevQuickLoginPanel /> (developer UI on login, gated by DEV_TOOLS_ENABLED)
//   - /api/auth/otp/verify via dev fallback (only for allowlisted phones in dev/preview)
//   - src/db/seed-db.ts (idempotent seed, dev/preview only)
//
// SECURITY: These accounts MUST NEVER be usable in Production.
// - OTP 603770 is ONLY valid for these 5 phones
// - ONLY in Development / preview with a SERVER-ONLY auth opt-in
//   (ALLOW_TEST_AUTH or E2E_ALLOW_TEST_AUTH). A client-visible
//   NEXT_PUBLIC_* flag can never enable them.
// - NEVER for normal numbers
// - NEVER in Production
// - NEVER via global code === "603770" bypass
// - Production must have DEV_TOOLS_ENABLED=false, dev-login disabled, fixed OTP disabled

import type { Role } from "@/core/auth/rbac";

export type VerificationStatus = "verified" | "pending" | "not_started" | "approved" | "rejected" | "under_review" | "expired" | "suspended";
export type VerificationLevel = "BASIC" | "VERIFIED" | "PROFESSIONALLY_VERIFIED" | "TRUSTED";

export interface TestAccount {
  id: string;
  role: Role;
  roleLabel: string;
  phone: string;
  otp: string; // fixed dev OTP 603770
  firstName: string;
  lastName: string;
  emoji: string;
  redirectPath: string;
  verificationStatus?: VerificationStatus;
  verificationLevel?: VerificationLevel;
  developmentOnly: true;
}

export const TEST_ACCOUNTS: TestAccount[] = [
  {
    id: "usr_superadmin_dev",
    role: "super_admin",
    roleLabel: "مدیر ارشد",
    phone: "09137347258",
    otp: "603770",
    firstName: "مدیر",
    lastName: "ارشد - تست",
    emoji: "👑",
    redirectPath: "/super-admin",
    verificationStatus: "verified",
    verificationLevel: "TRUSTED",
    developmentOnly: true,
  },
  {
    id: "usr_verified_specialist_dev",
    role: "specialist",
    roleLabel: "متخصص احراز هویت‌شده",
    phone: "09012346778",
    otp: "603770",
    firstName: "متخصص",
    lastName: "تاییدشده - تست",
    emoji: "✅",
    redirectPath: "/specialist/dashboard",
    verificationStatus: "verified",
    verificationLevel: "PROFESSIONALLY_VERIFIED",
    developmentOnly: true,
  },
  {
    id: "usr_unverified_specialist_dev",
    role: "specialist",
    roleLabel: "متخصص احراز هویت‌نشده",
    phone: "09137343504",
    otp: "603770",
    firstName: "متخصص",
    lastName: "تاییدنشده - تست",
    emoji: "⏳",
    redirectPath: "/specialist/dashboard",
    verificationStatus: "pending",
    verificationLevel: "BASIC",
    developmentOnly: true,
  },
  {
    id: "usr_customer_dev",
    role: "client",
    roleLabel: "مشتری",
    phone: "09135901481",
    otp: "603770",
    firstName: "مشتری",
    lastName: "تست",
    emoji: "🧑",
    redirectPath: "/client/dashboard",
    developmentOnly: true,
  },
  {
    id: "usr_support_dev",
    role: "support_agent",
    roleLabel: "پشتیبان",
    phone: "09939538941",
    otp: "603770",
    firstName: "پشتیبان",
    lastName: "تست",
    emoji: "🎧",
    redirectPath: "/support/desk",
    developmentOnly: true,
  },
];

export function findTestAccountByPhone(phone: string): TestAccount | undefined {
  const cleaned = phone.replace(/[\s\-()]+/g, "");
  return TEST_ACCOUNTS.find((a) => a.phone === cleaned);
}

export function isTestPhone(phone: string): boolean {
  return !!findTestAccountByPhone(phone);
}

export function resolveRedirectPath(role: Role): string {
  return TEST_ACCOUNTS.find((a) => a.role === role)?.redirectPath || "/client/dashboard";
}

// Legacy compatibility: old code used TEST_ACCOUNTS.map, keep export but now only 5
export const OLD_TEST_PHONES_REMOVED = [
  "09123456789",
  "09123456780",
  "09123456781",
  "09123456782",
  "09123456783",
  "09123456784",
  "09123456785",
  "09123456787",
  "09120000002",
  "09120000004",
  "09120000005",
];
