"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  Search,
  Bell,
  User,
  LogOut,
  Settings,
  MessageSquare,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { notificationService } from "@/core/services/notificationService";

interface NavbarUser {
  firstName?: string;
  role?: string;
  avatarUrl?: string | null;
  isAuthenticated?: boolean;
}

interface NavbarProps {
  /** Optional override. When omitted, the live session is used. */
  user?: NavbarUser | null;
  onLogout?: () => void;
}

export function Navbar({ user: userOverride, onLogout }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const router = useRouter();
  const pathname = usePathname();
  const session = useCurrentUser();

  // Boot notification polling when a user is authenticated.
  useEffect(() => {
    if (session.isAuthenticated && session.user?.id) {
      notificationService.fetchNotifications();
      notificationService.startPolling(60000);
    }

    return () => {
      notificationService.stopPolling();
    };
  }, [session.isAuthenticated, session.user?.id]);

  // Real unread count for the notification bell.
  useEffect(() => {
    if (!session.isAuthenticated) return;

    let active = true;

    fetch("/api/notifications", {
      headers: authHeaders(),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d?.success) return;

        const unread = (
          d.data as Array<{ isRead: boolean }>
        ).filter((n) => !n.isRead).length;

        setUnreadNotifications(unread);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [session.isAuthenticated]);

  // Live session drives the UI unless a caller explicitly overrides it.
  const user: NavbarUser | null =
    userOverride ??
    (session.isAuthenticated && session.user
      ? {
          firstName: session.user.firstName,
          role: session.user.role,
          avatarUrl: session.user.avatarUrl,
          isAuthenticated: true,
        }
      : null);

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
      return;
    }

    session.logout();

    // Mission rule: logout always lands on the public landing page.
    router.push("/");
  };

  return (
    <nav className="sticky top-0 z-40 bg-bg/80 backdrop-blur-xl border-b border-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">

          {/* =========================================================
              KARIXO OFFICIAL BRAND LOGO
              Asset:
              /public/brand/logo/karixo-logo.png

              Public URL:
              /brand/logo/karixo-logo.png
              ========================================================= */}
          <div className="flex items-center gap-8">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              aria-label="کاریکسو"
              className="flex items-center gap-2 font-black text-xl text-text shrink-0"
            >
              <Image
                src="/brand/logo/karixo-logo.png"
                alt="کاریکسو"
                width={42}
                height={42}
                priority
                className="h-9 w-9 sm:h-10 sm:w-10 object-contain"
              />

              <span className="text-text font-black">
                کاریکسو
              </span>
            </Link>

            {/* Desktop Nav */}
            <div className="hidden md:flex items-center gap-1">
              <Link
                href="/explore"
                className="px-4 py-2 text-sm text-text-secondary hover:text-text hover:bg-surface rounded-xl transition-colors"
              >
                بازار
              </Link>

              <Link
                href="/services"
                className="px-4 py-2 text-sm text-text-secondary hover:text-text hover:bg-surface rounded-xl transition-colors"
              >
                خدمات
              </Link>

              <Link
                href="/specialists"
                className="px-4 py-2 text-sm text-text-secondary hover:text-text hover:bg-surface rounded-xl transition-colors"
              >
                متخصصین
              </Link>

              <Link
                href="/client/create-request"
                className="px-4 py-2 text-sm text-text-secondary hover:text-text hover:bg-surface rounded-xl transition-colors"
              >
                ثبت درخواست
              </Link>

              <Link
                href="/about"
                className="px-4 py-2 text-sm text-text-secondary hover:text-text hover:bg-surface rounded-xl transition-colors"
              >
                درباره ما
              </Link>
            </div>
          </div>

          {/* Global search */}
          <Link
            href="/search"
            aria-label="جستجوی سراسری"
            className="hidden md:flex items-center gap-2 px-4 py-2 mx-4 flex-1 max-w-xs rounded-xl border border-border
              bg-surface text-sm text-text-muted transition-colors hover:border-border-light hover:text-text-secondary"
          >
            <Search
              size={16}
              aria-hidden="true"
            />

            جستجو در کاریکسو...
          </Link>

          {/* Right side */}
          <div className="flex items-center gap-3">
            {user?.isAuthenticated ? (
              <>
                {/* Notifications */}
                <Link
                  href="/notifications"
                  aria-label={
                    unreadNotifications > 0
                      ? `اعلان‌ها (${unreadNotifications.toLocaleString(
                          "fa-IR"
                        )} خوانده نشده)`
                      : "اعلان‌ها"
                  }
                  className="relative p-2 rounded-xl hover:bg-surface text-text-secondary hover:text-text transition-colors"
                >
                  <Bell
                    size={20}
                    aria-hidden="true"
                  />

                  {unreadNotifications > 0 && (
                    <span
                      className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-danger
                      text-[9px] font-bold text-white flex items-center justify-center"
                    >
                      {unreadNotifications > 9
                        ? "۹+"
                        : unreadNotifications.toLocaleString("fa-IR")}
                    </span>
                  )}
                </Link>

                {/* Messages */}
                <Link
                  href="/chat"
                  aria-label="پیام‌ها"
                  className="p-2 rounded-xl hover:bg-surface text-text-secondary hover:text-text transition-colors"
                >
                  <MessageSquare
                    size={20}
                    aria-hidden="true"
                  />
                </Link>

                {/* User menu */}
                <div className="relative">
                  <button
                    onClick={() =>
                      setUserMenuOpen(!userMenuOpen)
                    }
                    aria-label="منوی حساب کاربری"
                    aria-expanded={userMenuOpen}
                    className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-surface transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold text-sm">
                      {user.firstName?.[0] || "ک"}
                    </div>

                    <span className="hidden sm:block text-sm text-text">
                      {user.firstName || "کاربر"}
                    </span>
                  </button>

                  {userMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={() =>
                          setUserMenuOpen(false)
                        }
                      />

                      <div className="absolute left-0 top-full mt-2 w-56 bg-surface border border-border rounded-2xl shadow-2xl z-20 overflow-hidden">
                        <div className="p-3 border-b border-border">
                          <p className="text-sm font-medium">
                            {user.firstName || "کاربر"}
                          </p>

                          <p className="text-xs text-text-muted mt-0.5">
                            {user.role === "client"
                              ? "مشتری"
                              : user.role === "specialist"
                              ? "متخصص"
                              : user.role === "admin"
                              ? "مدیر"
                              : "کاربر"}
                          </p>
                        </div>

                        <div className="p-2">
                          {user.role === "client" && (
                            <Link
                              href="/client/dashboard"
                              onClick={() =>
                                setUserMenuOpen(false)
                              }
                              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-surface-hover transition-colors"
                            >
                              <User
                                size={16}
                                aria-hidden="true"
                              />
                              داشبورد
                            </Link>
                          )}

                          {user.role === "specialist" && (
                            <Link
                              href="/specialist/dashboard"
                              onClick={() =>
                                setUserMenuOpen(false)
                              }
                              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-surface-hover transition-colors"
                            >
                              <User
                                size={16}
                                aria-hidden="true"
                              />
                              داشبورد متخصص
                            </Link>
                          )}

                          {user.role === "admin" && (
                            <Link
                              href="/admin/dashboard"
                              onClick={() =>
                                setUserMenuOpen(false)
                              }
                              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-surface-hover transition-colors"
                            >
                              <Settings
                                size={16}
                                aria-hidden="true"
                              />
                              پنل مدیریت
                            </Link>
                          )}

                          <Link
                            href="/profile"
                            onClick={() =>
                              setUserMenuOpen(false)
                            }
                            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-surface-hover transition-colors"
                          >
                            <User
                              size={16}
                              aria-hidden="true"
                            />
                            پروفایل
                          </Link>

                          <button
                            onClick={() => {
                              setUserMenuOpen(false);
                              handleLogout();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-danger hover:bg-surface-hover transition-colors"
                          >
                            <LogOut
                              size={16}
                              aria-hidden="true"
                            />
                            خروج
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/login">
                  <Button
                    variant="ghost"
                    size="sm"
                  >
                    ورود
                  </Button>
                </Link>

                <Link href="/register">
                  <Button size="sm">
                    ثبت‌نام
                  </Button>
                </Link>
              </div>
            )}

            {/* Mobile menu button */}
            <button
              onClick={() =>
                setMobileOpen(!mobileOpen)
              }
              aria-label={
                mobileOpen
                  ? "بستن منو"
                  : "باز کردن منو"
              }
              aria-expanded={mobileOpen}
              className="md:hidden p-2 rounded-xl hover:bg-surface text-text-secondary"
            >
              {mobileOpen ? (
                <X
                  size={20}
                  aria-hidden="true"
                />
              ) : (
                <Menu
                  size={20}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-surface bg-bg p-4 space-y-2">
          <Link
            href="/explore"
            onClick={() => setMobileOpen(false)}
            className="block px-4 py-3 rounded-xl hover:bg-surface text-sm"
          >
            بازار
          </Link>

          <Link
            href="/services"
            onClick={() => setMobileOpen(false)}
            className="block px-4 py-3 rounded-xl hover:bg-surface text-sm"
          >
            خدمات
          </Link>

          <Link
            href="/specialists"
            onClick={() => setMobileOpen(false)}
            className="block px-4 py-3 rounded-xl hover:bg-surface text-sm"
          >
            متخصصین
          </Link>

          <Link
            href="/client/create-request"
            onClick={() => setMobileOpen(false)}
            className="block px-4 py-3 rounded-xl hover:bg-surface text-sm"
          >
            ثبت درخواست
          </Link>

          <Link
            href="/about"
            onClick={() => setMobileOpen(false)}
            className="block px-4 py-3 rounded-xl hover:bg-surface text-sm"
          >
            درباره ما
          </Link>
        </div>
      )}
    </nav>
  );
}