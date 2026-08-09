"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, X, Search, Bell, User, LogOut, Settings, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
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
  const router = useRouter();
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
    router.push("/login");
  };

  return (
    <nav className="sticky top-0 z-40 bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2 font-black text-xl text-[#fafafa]">
              <span className="text-[#3b82f6] text-2xl">✦</span>
              کاریکسو
            </Link>

            {/* Desktop Nav */}
            <div className="hidden md:flex items-center gap-1">
              <Link
                href="/services"
                className="px-4 py-2 text-sm text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#18181b] rounded-xl transition-colors"
              >
                خدمات
              </Link>
              <Link
                href="/specialists"
                className="px-4 py-2 text-sm text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#18181b] rounded-xl transition-colors"
              >
                متخصصین
              </Link>
              <Link
                href="/about"
                className="px-4 py-2 text-sm text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#18181b] rounded-xl transition-colors"
              >
                درباره ما
              </Link>
            </div>
          </div>

          {/* Global search */}
          <Link
            href="/search"
            aria-label="جستجوی سراسری"
            className="hidden md:flex items-center gap-2 px-4 py-2 mx-4 flex-1 max-w-xs rounded-xl border border-[#27272a]
              bg-[#18181b] text-sm text-[#71717a] transition-colors hover:border-[#3f3f46] hover:text-[#a1a1aa]"
          >
            <Search size={16} />
            جستجو در کاریکسو...
          </Link>

          {/* Right side */}
          <div className="flex items-center gap-3">
            {user?.isAuthenticated ? (
              <>
                {/* Notifications */}
                <button className="relative p-2 rounded-xl hover:bg-[#18181b] text-[#a1a1aa] hover:text-[#fafafa] transition-colors">
                  <Bell size={20} />
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-[#ef4444] rounded-full" />
                </button>

                {/* Messages */}
                <Link
                  href="/chat"
                  className="p-2 rounded-xl hover:bg-[#18181b] text-[#a1a1aa] hover:text-[#fafafa] transition-colors"
                >
                  <MessageSquare size={20} />
                </Link>

                {/* User menu */}
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-[#18181b] transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#3b82f6]/20 flex items-center justify-center text-[#3b82f6] font-bold text-sm">
                      {user.firstName?.[0] || "ک"}
                    </div>
                    <span className="hidden sm:block text-sm text-[#fafafa]">{user.firstName || "کاربر"}</span>
                  </button>

                  {userMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                      <div className="absolute left-0 top-full mt-2 w-56 bg-[#18181b] border border-[#27272a] rounded-2xl shadow-2xl z-20 overflow-hidden">
                        <div className="p-3 border-b border-[#27272a]">
                          <p className="text-sm font-medium">{user.firstName || "کاربر"}</p>
                          <p className="text-xs text-[#71717a] mt-0.5">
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
                              onClick={() => setUserMenuOpen(false)}
                              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-[#27272a] transition-colors"
                            >
                              <User size={16} />
                              داشبورد
                            </Link>
                          )}
                          {user.role === "specialist" && (
                            <Link
                              href="/specialist/dashboard"
                              onClick={() => setUserMenuOpen(false)}
                              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-[#27272a] transition-colors"
                            >
                              <User size={16} />
                              داشبورد متخصص
                            </Link>
                          )}
                          {user.role === "admin" && (
                            <Link
                              href="/admin/dashboard"
                              onClick={() => setUserMenuOpen(false)}
                              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-[#27272a] transition-colors"
                            >
                              <Settings size={16} />
                              پنل مدیریت
                            </Link>
                          )}
                          <Link
                            href="/profile"
                            onClick={() => setUserMenuOpen(false)}
                            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm hover:bg-[#27272a] transition-colors"
                          >
                            <User size={16} />
                            پروفایل
                          </Link>
                          <button
                            onClick={() => {
                              setUserMenuOpen(false);
                              handleLogout();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-[#ef4444] hover:bg-[#27272a] transition-colors"
                          >
                            <LogOut size={16} />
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
                  <Button variant="ghost" size="sm">
                    ورود
                  </Button>
                </Link>
                <Link href="/register">
                  <Button size="sm">ثبت‌نام</Button>
                </Link>
              </div>
            )}

            {/* Mobile menu button */}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-2 rounded-xl hover:bg-[#18181b] text-[#a1a1aa]"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#18181b] bg-[#09090b] p-4 space-y-2">
          <Link href="/services" onClick={() => setMobileOpen(false)} className="block px-4 py-3 rounded-xl hover:bg-[#18181b] text-sm">
            خدمات
          </Link>
          <Link href="/specialists" onClick={() => setMobileOpen(false)} className="block px-4 py-3 rounded-xl hover:bg-[#18181b] text-sm">
            متخصصین
          </Link>
          <Link href="/about" onClick={() => setMobileOpen(false)} className="block px-4 py-3 rounded-xl hover:bg-[#18181b] text-sm">
            درباره ما
          </Link>
        </div>
      )}
    </nav>
  );
}
