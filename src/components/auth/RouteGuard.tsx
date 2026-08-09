"use client";

// ─── KARIXO ROUTE GUARD ───────────────────────────────────────────────────
// Client-side access control wrapper for protected pages.
// Server-side enforcement still happens in API routes; this prevents
// unauthorized UI from rendering and guides the user to the right place.

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ShieldAlert, LogIn } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import type { Role } from "@/core/auth/rbac";

interface RouteGuardProps {
  children: React.ReactNode;
  /** Roles allowed to view this page. */
  allow: Role[];
  /** Where to send unauthorized-but-logged-in users. */
  fallbackHref?: string;
}

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-[#09090b] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-[#27272a] border-t-[#3b82f6] animate-spin" />
        <p className="text-sm text-[#71717a]">در حال بررسی دسترسی...</p>
      </div>
    </div>
  );
}

export function RouteGuard({ children, allow, fallbackHref }: RouteGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useCurrentUser();

  // Send guests to login, preserving their intended destination.
  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  if (isLoading) return <LoadingScreen />;

  // Redirect in progress.
  if (!isAuthenticated || !user) return <LoadingScreen />;

  // Logged in, but wrong role.
  if (!allow.includes(user.role)) {
    const homeByRole: Record<string, string> = {
      client: "/client/dashboard",
      specialist: "/specialist/dashboard",
      moderator: "/admin/dashboard",
      support_agent: "/admin/dashboard",
      financial_manager: "/admin/dashboard",
      admin: "/admin/dashboard",
      super_admin: "/admin/dashboard",
    };
    const target = fallbackHref || homeByRole[user.role] || "/";

    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#18181b] border border-[#27272a] rounded-3xl p-8 text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#ef4444]/10 flex items-center justify-center text-[#ef4444] mb-5">
            <ShieldAlert size={30} />
          </div>
          <h1 className="text-xl font-bold mb-2">دسترسی غیرمجاز</h1>
          <p className="text-sm text-[#a1a1aa] leading-relaxed mb-6">
            شما با نقش فعلی خود اجازه مشاهده این صفحه را ندارید.
            در صورت نیاز با پشتیبانی تماس بگیرید.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <Link href={target as never}>
              <Button className="w-full sm:w-auto">بازگشت به داشبورد</Button>
            </Link>
            <Link href="/support">
              <Button variant="outline" className="w-full sm:w-auto">
                تماس با پشتیبانی
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/** Convenience wrapper for the whole admin area. */
export function AdminGuard({ children }: { children: React.ReactNode }) {
  return (
    <RouteGuard allow={["moderator", "support_agent", "financial_manager", "admin", "super_admin"]}>
      {children}
    </RouteGuard>
  );
}

/** Convenience wrapper for client-only pages. */
export function ClientGuard({ children }: { children: React.ReactNode }) {
  return <RouteGuard allow={["client", "admin", "super_admin"]}>{children}</RouteGuard>;
}

/** Convenience wrapper for specialist-only pages. */
export function SpecialistGuard({ children }: { children: React.ReactNode }) {
  return <RouteGuard allow={["specialist", "admin", "super_admin"]}>{children}</RouteGuard>;
}

/** Super Admin only — full system control. */
export function SuperAdminGuard({ children }: { children: React.ReactNode }) {
  return <RouteGuard allow={["super_admin"]}>{children}</RouteGuard>;
}

/** Financial Manager workspace. */
export function FinanceGuard({ children }: { children: React.ReactNode }) {
  return <RouteGuard allow={["financial_manager", "admin", "super_admin"]}>{children}</RouteGuard>;
}

/** Moderator workspace. */
export function ModeratorGuard({ children }: { children: React.ReactNode }) {
  return <RouteGuard allow={["moderator", "admin", "super_admin"]}>{children}</RouteGuard>;
}

/** Support Agent workspace. */
export function SupportDeskGuard({ children }: { children: React.ReactNode }) {
  return <RouteGuard allow={["support_agent", "admin", "super_admin"]}>{children}</RouteGuard>;
}
