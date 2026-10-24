// ─── KARIXO AUTH ENTRY REGISTRY (SINGLE SOURCE OF TRUTH) ───────────────────
// Every login screen on the platform is a named "entry". Separating the
// entries lets each audience reach authentication through its own address,
// with its own copy, its own allowed roles and its own policy:
//
//   /login                     → public      (client, specialist)
//   /admin/login               → admin       (all staff roles)
//   /super-admin/login         → super-admin (super_admin)
//   /moderator/login           → moderator   (moderator, admin, super_admin)
//   /finance/login             → finance     (financial_manager, admin, super_admin)
//   /support/desk/login        → support     (support_agent, admin, super_admin)
//
// This module is intentionally PURE and DEPENDENCY-FREE (types only, no DB,
// no React, no Next internals) because it is imported by:
//   • the edge proxy            (must stay bundle-safe — see proxy-bundle test)
//   • the server page guard     (src/app/api/_lib/page-guard.ts)
//   • the auth API routes       (OTP / WebAuthn / recovery verify)
//   • the login screens         (browser + server components)
//
// Security contract enforced by the API routes:
//   • an account may only obtain a session through an entry that lists its
//     role — a staff account posting to the public entry, or a client posting
//     to a staff entry, is rejected with `WRONG_ENTRY` AFTER the OTP has been
//     verified (so it is never an account-existence oracle).
//   • the public entry never issues a passkey challenge: passkeys are a staff
//     credential (see WEB_AUTHN_STAFF_ROLES) and live on staff entries only.

import type { Role } from "./rbac";

export type AuthEntryKey =
  | "public"
  | "admin"
  | "super-admin"
  | "moderator"
  | "finance"
  | "support";

/** Every privileged (non-public) role. Mirrors the staff TOTP role list. */
export const STAFF_ROLES: readonly Role[] = [
  "moderator",
  "support_agent",
  "financial_manager",
  "admin",
  "super_admin",
];

export interface AuthEntryDefinition {
  key: AuthEntryKey;
  /** Canonical login URL. Must be unique across the registry. */
  path: string;
  /** `true` for organizational (staff) entries. */
  staff: boolean;
  /** Roles that may authenticate through this entry. */
  roles: readonly Role[];
  /** Short label rendered as a pill on the login screen. */
  label: string;
  /** Heading of the login card. */
  title: string;
  /** Supporting line under the card heading. */
  subtitle: string;
  /** Hero (right column) supporting line. */
  heroSubtitle: string;
  /** Hero third line. */
  heroTagline: string;
  /**
   * Whether this entry may offer the WebAuthn "passkey" button. Passkeys are
   * only enrollable by admin / super_admin, so only entries that accept those
   * roles can realistically use it. The public entry is ALWAYS false.
   */
  passkey: boolean;
}

export const PUBLIC_ENTRY_PATH = "/login";

const PUBLIC_ENTRY: AuthEntryDefinition = {
  key: "public",
  path: PUBLIC_ENTRY_PATH,
  staff: false,
  roles: ["client", "specialist"],
  label: "ورود عمومی",
  title: "ورود به حساب",
  subtitle: "شماره موبایل خود را وارد کنید",
  heroSubtitle: "پلتفرم هوشمند خدمات تخصصی",
  heroTagline: "ارتباط امن، پرداخت مطمئن، اجرای حرفه‌ای خدمات",
  passkey: false,
};

export const AUTH_ENTRIES: Readonly<Record<AuthEntryKey, AuthEntryDefinition>> = {
  public: PUBLIC_ENTRY,
  admin: {
    key: "admin",
    path: "/admin/login",
    staff: true,
    roles: STAFF_ROLES,
    label: "مدیریت",
    title: "ورود مدیران",
    subtitle: "این ورودی مخصوص مدیران و کارکنان کاریکسو است",
    heroSubtitle: "ورودی اختصاصی مدیریت",
    heroTagline: "دسترسی سازمانی، جدا از ورود عمومی کاربران",
    // Only admin / super_admin can enroll a passkey; the button is shown on
    // this entry because both roles are accepted here.
    passkey: true,
  },
  "super-admin": {
    key: "super-admin",
    path: "/super-admin/login",
    staff: true,
    roles: ["super_admin"],
    label: "مدیر ارشد",
    title: "ورود مدیر ارشد",
    subtitle: "این ورودی فقط برای مدیر ارشد سامانه است",
    heroSubtitle: "ورودی اختصاصی مدیر ارشد",
    heroTagline: "کنترل کامل سامانه، تنها با احراز هویت مدیر ارشد",
    passkey: true,
  },
  moderator: {
    key: "moderator",
    path: "/moderator/login",
    staff: true,
    roles: ["moderator", "admin", "super_admin"],
    label: "نظارت",
    title: "ورود ناظران",
    subtitle: "این ورودی مخصوص تیم نظارت و بازبینی محتواست",
    heroSubtitle: "ورودی اختصاصی تیم نظارت",
    heroTagline: "بازبینی محتوا، رسیدگی به گزارش‌ها و کنترل کیفیت",
    passkey: false,
  },
  finance: {
    key: "finance",
    path: "/finance/login",
    staff: true,
    roles: ["financial_manager", "admin", "super_admin"],
    label: "مالی",
    title: "ورود مدیران مالی",
    subtitle: "این ورودی مخصوص واحد مالی و تسویه‌هاست",
    heroSubtitle: "ورودی اختصاصی واحد مالی",
    heroTagline: "اسکرو، تسویه و گزارش‌های مالی در یک محیط ایزوله",
    passkey: false,
  },
  support: {
    key: "support",
    path: "/support/desk/login",
    staff: true,
    roles: ["support_agent", "admin", "super_admin"],
    label: "پشتیبانی",
    title: "ورود تیم پشتیبانی",
    subtitle: "این ورودی مخصوص میز پشتیبانی کاریکسوست",
    heroSubtitle: "ورودی اختصاصی میز پشتیبانی",
    heroTagline: "تیکت‌ها، گفتگوها و پیگیری درخواست کاربران",
    passkey: false,
  },
};

/** Ordered list (stable for UI rendering). */
export const AUTH_ENTRY_LIST: readonly AuthEntryDefinition[] = [
  AUTH_ENTRIES.public,
  AUTH_ENTRIES.admin,
  AUTH_ENTRIES["super-admin"],
  AUTH_ENTRIES.moderator,
  AUTH_ENTRIES.finance,
  AUTH_ENTRIES.support,
];

/** Canonical entry that OWNS each role. Staff roles never fall back to /login. */
export const ROLE_ENTRY: Readonly<Record<Role, AuthEntryKey>> = {
  guest: "public",
  client: "public",
  specialist: "public",
  moderator: "moderator",
  support_agent: "support",
  financial_manager: "finance",
  admin: "admin",
  super_admin: "super-admin",
};

export function isAuthEntryKey(value: unknown): value is AuthEntryKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(AUTH_ENTRIES, value)
  );
}

/** Resolve an entry by key, falling back to the public entry. */
export function authEntry(key: AuthEntryKey | string | null | undefined): AuthEntryDefinition {
  return isAuthEntryKey(key) ? AUTH_ENTRIES[key] : AUTH_ENTRIES.public;
}

/** The entry that owns `role` (its canonical login screen). */
export function entryForRole(role: Role | string | null | undefined): AuthEntryDefinition {
  const key = (role && ROLE_ENTRY[role as Role]) || "public";
  return AUTH_ENTRIES[key as AuthEntryKey];
}

/** Canonical login URL for a role. Unknown/guest roles go to /login. */
export function loginPathForRole(role: Role | string | null | undefined): string {
  return entryForRole(role).path;
}

/**
 * True when `role` is allowed to authenticate through `entry`.
 * Wrong-entry attempts are rejected server-side with WRONG_ENTRY.
 */
export function entryAllowsRole(
  entry: AuthEntryKey | string | null | undefined,
  role: Role | string | null | undefined
): boolean {
  if (!role || !isAuthEntryKey(entry)) return false;
  return authEntry(entry).roles.includes(role as Role);
}

/** True when the key names an organizational (staff) entry. */
export function isStaffEntry(entry: AuthEntryKey | string | null | undefined): boolean {
  return isAuthEntryKey(entry) && AUTH_ENTRIES[entry].staff;
}

/** True when the role belongs to the staff (non-public) audience. */
export function isStaffRole(role: Role | string | null | undefined): boolean {
  return !!role && STAFF_ROLES.includes(role as Role);
}

/** All staff entry paths (used by the edge proxy to exempt its own logins). */
export function staffEntryPaths(): string[] {
  return AUTH_ENTRY_LIST.filter((entry) => entry.staff).map((entry) => entry.path);
}

/** Normalize a URL pathname: strip query/trailing slash (keeps the root "/"). */
function normalizePath(pathname: string): string {
  if (!pathname) return "/";
  const withoutQuery = pathname.split("?")[0].split("#")[0];
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.replace(/\/+$/, "") || "/";
  }
  return withoutQuery;
}

/** The entry whose `path` is exactly this URL, or null. */
export function entryForLoginPath(pathname: string): AuthEntryDefinition | null {
  const normalized = normalizePath(pathname);
  return AUTH_ENTRY_LIST.find((entry) => entry.path === normalized) ?? null;
}

/**
 * Private page areas and the entry that owns them.
 *
 * A guest opening a private page is bounced to the entry below — never to a
 * shared `/login` — so the login screen and the area it unlocks belong to the
 * same audience. Longest prefix wins.
 */
export const PRIVATE_AREA_ENTRIES: readonly {
  prefix: string;
  entry: AuthEntryKey;
}[] = [
  { prefix: "/super-admin", entry: "super-admin" },
  { prefix: "/support/desk", entry: "support" },
  { prefix: "/moderator", entry: "moderator" },
  { prefix: "/finance", entry: "finance" },
  { prefix: "/admin", entry: "admin" },
  { prefix: "/client", entry: "public" },
  { prefix: "/specialist", entry: "public" },
  { prefix: "/profile", entry: "public" },
  { prefix: "/chat", entry: "public" },
  { prefix: "/notifications", entry: "public" },
  { prefix: "/requests", entry: "public" },
];

function pathMatchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The entry that guards a private page, or null for public pages. */
export function entryForPrivatePath(
  pathname: string
): AuthEntryDefinition | null {
  const normalized = normalizePath(pathname);
  // A login screen itself is never "guarded" by the area above it.
  if (entryForLoginPath(normalized)) return null;

  let best: { prefix: string; entry: AuthEntryKey } | null = null;
  for (const area of PRIVATE_AREA_ENTRIES) {
    if (!pathMatchesPrefix(normalized, area.prefix)) continue;
    if (!best || area.prefix.length > best.prefix.length) best = area;
  }
  return best ? AUTH_ENTRIES[best.entry] : null;
}
