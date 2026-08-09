"use client";

// ─── KARIXO CURRENT USER HOOK ─────────────────────────────────────────────
// Single source of truth for client-side session state.
// Reads from localStorage (set at login) and stays in sync across tabs.

import { useEffect, useState, useCallback } from "react";
import type { Role } from "@/core/auth/rbac";

export interface CurrentUser {
  id: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  role: Role;
}

export interface CurrentUserState {
  user: CurrentUser | null;
  isAuthenticated: boolean;
  /** True until the first client-side read completes (prevents hydration flicker). */
  isLoading: boolean;
  logout: () => void;
}

const STORAGE_KEY = "karixo_user";
const TOKEN_KEY = "karixo_token";
const SYNC_EVENT = "karixo:auth-change";

function readStoredUser(): CurrentUser | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem(TOKEN_KEY);
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!token || !raw) return null;

    const parsed = JSON.parse(raw) as Partial<CurrentUser>;
    if (!parsed || typeof parsed !== "object" || !parsed.role) return null;

    return {
      id: parsed.id || "unknown",
      phone: parsed.phone,
      firstName: parsed.firstName,
      lastName: parsed.lastName,
      avatarUrl: parsed.avatarUrl ?? null,
      role: parsed.role as Role,
    };
  } catch {
    return null;
  }
}

/** Notifies every mounted hook instance in the current tab. */
export function broadcastAuthChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SYNC_EVENT));
}

export function useCurrentUser(): CurrentUserState {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(() => {
    setUser(readStoredUser());
    setIsLoading(false);
  }, []);

  useEffect(() => {
    refresh();

    // Same-tab updates (login / logout / profile edit).
    window.addEventListener(SYNC_EVENT, refresh);
    // Cross-tab updates.
    window.addEventListener("storage", refresh);

    return () => {
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);

  const logout = useCallback(() => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
    setUser(null);
    broadcastAuthChange();
  }, []);

  return {
    user,
    isAuthenticated: !!user,
    isLoading,
    logout,
  };
}
