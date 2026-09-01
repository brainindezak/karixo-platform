// ─── KARIXO WEBSOCKET/REALTIME SERVICE (P1) ────────────────────────────────
// Real Supabase Realtime client behind the same public API the app already
// used (connect / on(type, handler) / off / onError / send / close), so
// components subscribe exactly as they did to the mock.
//
// Transport: Supabase Realtime Postgres Changes on `messages` and
// `notifications`. The server (migration 0029 RLS) only delivers rows the
// caller may see — a non-participant receives nothing. REST + DB remain the
// system of record; realtime never mutates state and nothing privileged
// depends on it.
//
// Fallback (fail-open to REST):
//   * REALTIME_ENABLED !== "true" → connect() is a no-op; components keep
//     their existing REST fetches (chat mount/switch, 60 s notification
//     polling). on() returns a no-op unsubscribe.
//   * Token mint fails (503) or the socket errors → an error is emitted via
//     onError; REST polling continues.
//   * The 5-minute JWT is re-minted and re-applied before expiry.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  REALTIME_CHANNELS,
  mapPostgresChange,
  type RealtimeEventType,
} from "@/core/realtime/channelTypes";

type MessageHandler = (data: unknown) => void;
type ErrorHandler = (error: Error) => void;

const REALTIME_ENABLED = process.env.NEXT_PUBLIC_REALTIME_ENABLED === "true";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

const TOKEN_REFRESH_MS = 240_000; // re-apply the 5-min JWT before it expires

class RealtimeWs {
  private client: SupabaseClient | null = null;
  private userId = "";
  private listeners = new Map<string, Set<MessageHandler>>();
  private errorListeners = new Set<ErrorHandler>();
  private tokenRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  /** Store the user id and kick off the connection once (idempotent). */
  connect(userId: string) {
    this.userId = userId;
    if (!this.started && typeof window !== "undefined") {
      this.started = true;
      void this.init();
    }
  }

  private async init() {
    if (!REALTIME_ENABLED || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
      // REST fallback mode — components already fetch; stay silent.
      return;
    }
    try {
      const tokenRes = await fetch("/api/realtime/token", { method: "POST" });
      if (!tokenRes.ok) {
        this.emitError(new Error(`realtime token unavailable (${tokenRes.status}) — REST fallback`));
        return;
      }
      const body = (await tokenRes.json()) as { data?: { token: string } };
      const token = body.data?.token;
      if (!token) {
        this.emitError(new Error("realtime token missing from response — REST fallback"));
        return;
      }

      this.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        realtime: { params: { eventsPerSecond: 5 } },
      });
      this.client.realtime.setAuth(token);

      this.client
        .channel(REALTIME_CHANNELS.messages)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages" },
          (payload) => {
            const evt = mapPostgresChange(payload as never);
            if (evt) this.emit(evt.type, evt);
          }
        )
        .subscribe();

      this.client
        .channel(REALTIME_CHANNELS.notifications)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications" },
          (payload) => {
            const evt = mapPostgresChange(payload as never);
            if (evt) this.emit(evt.type, evt);
          }
        )
        .subscribe();

      // Re-mint + re-apply before the 5-minute JWT expires (documented
      // requirement: setAuth must be re-applied on refresh).
      this.tokenRefreshTimer = setInterval(async () => {
        try {
          const res = await fetch("/api/realtime/token", { method: "POST" });
          if (res.ok) {
            const next = (await res.json()) as { data?: { token: string } };
            if (next.data?.token) this.client?.realtime.setAuth(next.data.token);
          }
        } catch {
          /* keep current token; next tick retries */
        }
      }, TOKEN_REFRESH_MS);
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error("realtime init failed — REST fallback"));
    }
  }

  on(type: string, handler: MessageHandler): () => void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(handler);
    return () => this.listeners.get(type)?.delete(handler);
  }

  off(type: string, handler: MessageHandler) {
    this.listeners.get(type)?.delete(handler);
  }

  onError(handler: ErrorHandler): () => void {
    this.errorListeners.add(handler);
    return () => this.errorListeners.delete(handler);
  }

  /**
   * Receive-only transport (Postgres Changes). Kept for API compatibility
   * with the mock; sending over realtime is intentionally unsupported.
   */
  send(_type: string, _data: unknown) {
    /* no-op */
  }

  close() {
    if (this.tokenRefreshTimer) {
      clearInterval(this.tokenRefreshTimer);
      this.tokenRefreshTimer = null;
    }
    void this.client?.removeAllChannels();
    this.client = null;
    this.listeners.clear();
    this.errorListeners.clear();
    this.started = false;
  }

  private emit(type: RealtimeEventType, data: unknown) {
    this.listeners.get(type)?.forEach((h) => h(data));
  }

  private emitError(error: Error) {
    this.errorListeners.forEach((h) => h(error));
  }
}

export const wsService = new RealtimeWs();
