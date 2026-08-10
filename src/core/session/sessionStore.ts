// ─── KARIXO SHARED SESSION STORE ──────────────────────────────────────────
// Single subscription source for client-side session state.
//
// Architecture (useSyncExternalStore):
//   External session storage (localStorage: karixo_token + karixo_user)
//     ↓  shared snapshot / subscription layer (this module)
//     ↓  useSyncExternalStore
//     ↓  React components / hooks (useCurrentUser, pages)
//
// - getServerSnapshot is a deterministic constant (anonymous, unresolved) so
//   server rendering never touches window/localStorage.
// - getSnapshot lazily reads localStorage on the first client call and caches
//   a STABLE snapshot object; the cached reference only changes when the
//   underlying session actually changes (avoids needless re-renders).
// - subscribe listens to the app's own broadcast event (same-tab mutations:
//   login / logout / profile save / dev login all call broadcastAuthChange)
//   AND the native `storage` event (cross-tab mutations).
//
// This replaces the previous per-component `useEffect` + localStorage reads.

import type { Role } from "@/core/auth/rbac";

export interface SessionUser {
  id: string;
  phone?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  role: Role;
}

export interface SessionSnapshot {
  user: SessionUser | null;
  /** False during SSR/hydration — becomes true once the client has read storage. */
  resolved: boolean;
}

const STORAGE_KEY = "karixo_user";
export const SYNC_EVENT = "karixo:auth-change";

/** Deterministic server snapshot: anonymous, unresolved. */
const SERVER_SNAPSHOT: SessionSnapshot = { user: null, resolved: false };

type Listener = () => void;
const listeners = new Set<Listener>();

// `undefined` sentinel guarantees the first client read always refreshes.
let cachedRaw: string | null | undefined = undefined;
let cachedUser: SessionUser | null = null;
let cachedSnapshot: SessionSnapshot = SERVER_SNAPSHOT;
let cacheInitialized = false;

function parseUser(raw: string | null): SessionUser | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionUser>;
    if (!parsed || typeof parsed !== "object" || !parsed.role) return null;
    return {
      id: parsed.id || "unknown",
      phone: parsed.phone,
      email: parsed.email,
      firstName: parsed.firstName,
      lastName: parsed.lastName,
      avatarUrl: parsed.avatarUrl ?? null,
      role: parsed.role as Role,
    };
  } catch {
    return null;
  }
}

/** Re-reads storage. Returns true only when the session actually changed. */
function refreshCache(): boolean {
  if (typeof window === "undefined") return false;
  // The HttpOnly cookie is the authoritative credential; karixo_user only
  // carries the UI identity. Presence of a stored user implies an active
  // session (the server re-validates on every API call).
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) return false;
  cachedRaw = raw;
  cachedUser = parseUser(raw);
  cachedSnapshot = { user: cachedUser, resolved: true };
  return true;
}

function emitChange() {
  listeners.forEach((listener) => listener());
}

/** Client snapshot. Lazily initializes the cache on first call (client-only). */
export function getSessionSnapshot(): SessionSnapshot {
  if (!cacheInitialized) {
    cacheInitialized = true;
    refreshCache();
  }
  return cachedSnapshot;
}

/** Server snapshot — deterministic, never touches browser APIs. */
export function getSessionServerSnapshot(): SessionSnapshot {
  return SERVER_SNAPSHOT;
}

/**
 * Subscribes to session changes: the app's own broadcast event (same-tab
 * mutations) and the native `storage` event (other tabs).
 */
export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  const onChange = () => {
    if (refreshCache()) emitChange();
  };
  window.addEventListener(SYNC_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(listener);
    window.removeEventListener(SYNC_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Notifies every subscriber in the current tab after a session mutation. */
export function broadcastAuthChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SYNC_EVENT));
}
