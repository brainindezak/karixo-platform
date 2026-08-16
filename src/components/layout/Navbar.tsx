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
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { notificationService } from "@/core/services/notificationService";
import { soundEngine } from "@/core/sound/soundEngine";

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

  const navLinks = [
    { href: "/explore", label: "بازار خدمات" },
    { href: "/services", label: "دسته‌بندی‌ها" },
    { href: "/specialists", label: "متخصصین" },
    { href: "/client/create-request", label: "ثبت پروژه" },
    { href: "/about", label: "درباره کاریکسو" },
  ];

  return (
    <nav className="sticky top-0 z-40 bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          {/* KARIXO OFFICIAL BRAND LOGO */}
          <div className="flex items-center gap-8">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              aria-label="کاریکسو"
              className="flex items-center gap-2.5 font-black text-xl text-white shrink-0 group"
            >
              <div className="relative">
                <div className="absolute inset-0 bg-blue-500/30 rounded-full blur-md opacity-0 group-hover:opacity-100 transition-opacity" />
                <Image
                  src="/brand/logo/karixo-logo.png"
                  alt="کاریکسو"
                  width={38}
                  height={38}
                  priority
                  className="relative h-9 w-9 object-contain"
                />
              </div>

              <span className="text-white font-black tracking-tight text-lg">
                کاریکسو
              </span>
            </Link>

            {/* Desktop Nav Links */}
            <div className="hidden md:flex items-center gap-1">
              {navLinks.map((link) => {
                const isActive = pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-xl transition-all ${
                      isActive
                        ? "text-white bg-zinc-800/80 border border-zinc-700/80 shadow-xs"
                        : "text-zinc-400 hover:text-white hover:bg-zinc-900/60"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Global search */}
          <Link
            href="/search"
            aria-label="جستجوی سراسری"
            className="hidden lg:flex items-center gap-2.5 px-4 py-2 mx-4 flex-1 max-w-xs rounded-xl border border-zinc-800
              bg-zinc-900/60 text-xs text-zinc-400 transition-all hover:border-blue-500/40 hover:text-zinc-200 backdrop-blur-xs"
          >
            <Search size={15} aria-hidden="true" className="text-zinc-400" />
            <span>جستجو در خدمات، متخصصین و...</span>
          </Link>

          {/* Right side Actions */}
          <div className="flex items-center gap-2">
            {/* Sound Micro-Interaction Toggle */}
            <button
              onClick={() => {
                soundEngine.toggleMute();
                soundEngine.playClick();
                // Force update
                setMobileOpen((v) => v);
              }}
              aria-label="تنظیم صدای تعاملات سایت"
              title="فیدبک صوتی لوکس (روشن/خاموش)"
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer hidden sm:flex items-center justify-center border border-transparent hover:border-zinc-800"
            >
              <Volume2 size={16} />
            </button>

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
                  className="relative p-2 rounded-xl hover:bg-zinc-900 text-zinc-400 hover:text-white transition-colors"
                >
                  <Bell size={18} aria-hidden="true" />
                  {unreadNotifications > 0 && (
                    <span
                      className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500
                      text-[9px] font-bold text-white flex items-center justify-center animate-pulse"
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
                  className="p-2 rounded-xl hover:bg-zinc-900 text-zinc-400 hover:text-white transition-colors"
                >
                  <MessageSquare size={18} aria-hidden="true" />
                </Link>

                {/* User menu */}
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    aria-label="منوی حساب کاربری"
                    aria-expanded={userMenuOpen}
                    className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-zinc-900 border border-zinc-800 transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-black text-xs">
                      {user.firstName?.[0] || "ک"}
                    </div>

                    <span className="hidden sm:block text-xs font-bold text-zinc-200">
                      {user.firstName || "کاربر"}
                    </span>
                  </button>

                  {userMenuOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="بستن منوی کاربر"
                        tabIndex={-1}
                        className="fixed inset-0 z-10 cursor-default"
                        onClick={() => setUserMenuOpen(false)}
                      />

                      <div className="absolute left-0 top-full mt-2 w-56 bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl z-20 overflow-hidden backdrop-blur-xl">
                        <div className="p-3 border-b border-zinc-800 bg-zinc-900/40">
                          <p className="text-sm font-bold text-white">
                            {user.firstName || "کاربر"}
                          </p>
                          <p className="text-xs text-blue-400 mt-0.5">
                            {user.role === "client"
                              ? "کارفرما"
                              : user.role === "specialist"
                              ? "متخصص تایید شده"
                              : user.role === "admin"
                              ? "مدیریت سیستم"
                              : "کاربر"}
                          </p>
                        </div>

                        <div className="p-2 space-y-0.5">
                          {user.role === "client" && (
                            <Link
                              href="/client/dashboard"
                              onClick={() => setUserMenuOpen(false)}
                              className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
                            >
                              <User size={15} aria-hidden="true" />
                              میز کار کارفرما
                            </Link>
                          )}

                          {user.role === "specialist" && (
                            <Link
                              href="/specialist/dashboard"
                              onClick={() => setUserMenuOpen(false)}
                              className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
                            >
                              <User size={15} aria-hidden="true" />
                              میز کار متخصص
                            </Link>
                          )}

                          {user.role === "admin" && (
                            <Link
                              href="/admin/dashboard"
                              onClick={() => setUserMenuOpen(false)}
                              className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
                            >
                              <Settings size={15} aria-hidden="true" />
                              پنل مدیریت
                            </Link>
                          )}

                          <Link
                            href="/profile"
                            onClick={() => setUserMenuOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
                          >
                            <User size={15} aria-hidden="true" />
                            پروفایل و تنظیمات
                          </Link>

                          <button
                            onClick={() => {
                              setUserMenuOpen(false);
                              handleLogout();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors"
                          >
                            <LogOut size={15} aria-hidden="true" />
                            خروج از حساب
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
                  <Button variant="ghost" size="sm" className="text-zinc-300 hover:text-white text-xs">
                    ورود
                  </Button>
                </Link>

                <Link href="/register">
                  <Button size="sm" className="cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/20">
                    ثبت‌نام
                  </Button>
                </Link>
              </div>
            )}

            {/* Mobile menu trigger */}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label={mobileOpen ? "بستن منو" : "باز کردن منو"}
              aria-expanded={mobileOpen}
              className="md:hidden p-2 rounded-xl hover:bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
            >
              {mobileOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-zinc-800 bg-zinc-950/95 backdrop-blur-2xl p-4 space-y-2">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block px-4 py-3 rounded-xl hover:bg-zinc-900 text-sm font-medium text-zinc-200"
            >
              {link.label}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
export default Navbar;
