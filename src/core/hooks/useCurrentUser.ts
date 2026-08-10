"use client";

// ─── KARIXO CURRENT USER HOOK ─────────────────────────────────────────────
// Thin consumer of the shared session store (src/core/session/sessionStore).
// Subscribes via useSyncExternalStore — no effect-based synchronization, no
// duplicated localStorage parsing, hydration-safe by construction.

import { useCallback, useSyncExternalStore } from "react";
import {
  broadcastAuthChange,
  getSessionServerSnapshot,
  getSessionSnapshot,
  subscribeSession,
  type SessionUser,
} from "@/core/session/sessionStore";

export type { SessionUser as CurrentUser };

// Re-exported for existing callers (login / register / profile / dev panel).
export { broadcastAuthChange } from "@/core/session/sessionStore";

export interface CurrentUserState {
  user: SessionUser | null;
  isAuthenticated: boolean;
  /** True until the first client-side read completes (prevents hydration flicker). */
  isLoading: boolean;
  logout: () => void;
}

const TOKEN_KEY = "karixo_token";
const STORAGE_KEY = "karixo_user";

export function useCurrentUser(): CurrentUserState {
  const snapshot = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getSessionServerSnapshot
  );

  const logout = useCallback(() => {
    if (typeof window === "undefined") return;
    // Revoke the server-side session (cookie) and clear the local identity.
    fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
    // Notify the shared store (same-tab subscribers update immediately).
    broadcastAuthChange();
  }, []);

  return {
    user: snapshot.user,
    isAuthenticated: snapshot.user !== null,
    isLoading: !snapshot.resolved,
    logout,
  };
}
