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
//     their existing REST fetches (15 s foreground chat polling and focus/reconnect catch-up). on() returns a no-op unsubscribe.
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
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private tokenRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private consumers = 0;
  private generation = 0;

  /** Share a connection only among consumers of the same browser identity. */
  connect(userId: string): () => void {
    if (!userId || typeof window === "undefined") return () => {};
    if (this.userId !== userId) {
      this.disconnect();
      this.userId = userId;
      void this.init(userId, this.generation);
    }
    this.consumers++;
    const generation = this.generation;
    let released = false;
    return () => {
      if (released || generation !== this.generation) return;
      released = true;
      if (--this.consumers === 0) this.disconnect();
    };
  }

  private async init(userId: string, generation: number, attempt = 0) {
    if (!REALTIME_ENABLED || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
      // REST fallback mode — components already fetch; stay silent.
      return;
    }
    const current = () => generation === this.generation;
    const retry = () => {
      if (!current() || this.reconnectTimer !== null) return;
      const delay = Math.min(60_000, 1000 * 2 ** Math.min(attempt, 6)) + Math.random() * 750;
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (current()) void this.init(userId, generation, attempt + 1);
      }, delay);
    };
    const requestToken = () => fetch("/api/realtime/token", {
      method: "POST", headers: { "X-Karixo-Expected-User": userId }, cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    try {
      const tokenRes = await requestToken();
      if (!current()) return;
      if (!tokenRes.ok) {
        this.emitError(new Error(`realtime token unavailable (${tokenRes.status}) — REST fallback`));
        if (![401, 403, 409, 503].includes(tokenRes.status)) retry();
        // 503 can mean either temporary service failure or unconfigured token service.
        if (tokenRes.status === 503 && attempt < 5) retry();
        return;
      }
      const body = (await tokenRes.json()) as { data?: { token: string } };
      if (!current()) return;
      const token = body.data?.token;
      if (!token) {
        this.emitError(new Error("realtime token missing from response — REST fallback"));
        return;
      }

      const client = this.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        realtime: { params: { eventsPerSecond: 5 } },
      });
      await client.realtime.setAuth(token);
      if (!current()) return;

      client
        .channel(REALTIME_CHANNELS.messages)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages" },
          (payload) => {
            if (!current()) return;
            const evt = mapPostgresChange(payload as never);
            if (evt) this.emit(evt.type, evt);
          }
        )
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (payload) => {
          if (!current()) return;
          const event = mapPostgresChange(payload as never);
          if (event) this.emit(event.type, event);
        })
        .subscribe((status) => {
          if (current() && status === "SUBSCRIBED") this.emit("transport:subscribed", undefined);
        });

      client
        .channel(REALTIME_CHANNELS.notifications)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications" },
          (payload) => {
            if (!current()) return;
            const evt = mapPostgresChange(payload as never);
            if (evt) this.emit(evt.type, evt);
          }
        )
        .subscribe();

      // Re-mint + re-apply before the 5-minute JWT expires (documented
      // requirement: setAuth must be re-applied on refresh).
      this.tokenRefreshTimer = setInterval(async () => {
        try {
          const res = await requestToken();
          if (!current()) return;
          if (res.status === 401 || res.status === 409) {
            this.disconnect();
            return;
          }
          if (res.ok) {
            const next = (await res.json()) as { data?: { token: string } };
            if (current() && next.data?.token) await client.realtime.setAuth(next.data.token);
          }
        } catch {
          /* keep current token; next tick retries */
        }
      }, TOKEN_REFRESH_MS);
    } catch (err) {
      if (current()) {
        const partial = this.client;
        this.client = null;
        if (partial) {
          partial.realtime.disconnect();
          void partial.removeAllChannels().catch(() => {});
        }
        this.emitError(err instanceof Error ? err : new Error("realtime init failed — REST fallback"));
        retry();
      }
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

  private disconnect() {
    this.generation++;
    this.consumers = 0;
    this.userId = "";
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.tokenRefreshTimer) {
      clearInterval(this.tokenRefreshTimer);
      this.tokenRefreshTimer = null;
    }
    const client = this.client;
    this.client = null;
    if (client) {
      client.realtime.disconnect();
      void client.removeAllChannels().catch(() => {});
    }
  }

  close() {
    this.disconnect();
    this.listeners.clear();
    this.errorListeners.clear();
  }

  private emit(type: RealtimeEventType | "transport:subscribed", data: unknown) {
    this.listeners.get(type)?.forEach((h) => h(data));
  }

  private emitError(error: Error) {
    this.errorListeners.forEach((h) => h(error));
  }
}

export const wsService = new RealtimeWs();
