// ─── KARIXO AUTH SERVICE ──────────────────────────────────────────────────
import { apiService } from "./apiService";
import { loggerService } from "./loggerService";

export interface User {
  id: string;
  phone: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
  role: UserRole;
  isActive: boolean;
  isVerified: boolean;
}

export type UserRole =
  | "guest"
  | "client"
  | "specialist"
  | "moderator"
  | "support_agent"
  | "financial_manager"
  | "admin"
  | "super_admin";

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

type AuthCallback = (state: AuthState) => void;

class AuthService {
  private state: AuthState = {
    user: null,
    isAuthenticated: false,
    isLoading: true,
  };
  private listeners: AuthCallback[] = [];

  constructor() {
    this.loadSession();
  }

  private notify() {
    this.listeners.forEach((cb) => cb({ ...this.state }));
  }

  subscribe(callback: AuthCallback): () => void {
    this.listeners.push(callback);
    callback({ ...this.state });
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  getState(): AuthState {
    return { ...this.state };
  }

  async loadSession() {
    this.state.isLoading = true;
    this.notify();
    try {
      const res = await apiService.get<{ user: User }>("/auth/session");
      if (res.success && res.data?.user) {
        this.state.user = res.data.user;
        this.state.isAuthenticated = true;
      }
    } catch {
      // Not authenticated
    } finally {
      this.state.isLoading = false;
      this.notify();
    }
  }

  async requestOtp(phone: string): Promise<{ success: boolean; message: string }> {
    const res = await apiService.post("/auth/otp/request", { phone });
    if (res.success) {
      loggerService.info("OTP requested", { phone });
    }
    return {
      success: res.success,
      message: res.message || (res.success ? "کد تایید ارسال شد" : res.error || "خطا در ارسال کد"),
    };
  }

  async verifyOtp(
    phone: string,
    code: string,
    totp?: string
  ): Promise<{ success: boolean; message: string; user?: User }> {
    const res = await apiService.post<{ user: User }>("/auth/otp/verify", {
      phone,
      code,
      ...(totp ? { totp } : {}),
    });
    if (res.success && res.data) {
      // Session is an HttpOnly cookie — no token to store client-side.
      // The browser sends the cookie automatically on subsequent requests.
      this.state.user = res.data.user;
      this.state.isAuthenticated = true;
      this.notify();
      loggerService.info("User authenticated", { userId: res.data.user.id });
    }
    return {
      success: res.success,
      message: res.message || (res.success ? "ورود موفقیت‌آمیز بود" : res.error || "کد نامعتبر است"),
      user: res.data?.user,
    };
  }

  async loginWithPassword(
    phone: string,
    password: string
  ): Promise<{ success: boolean; message: string }> {
    const res = await apiService.post<{ user: User }>("/auth/login", {
      phone,
      password,
    });
    if (res.success && res.data) {
      // Session is an HttpOnly cookie — no token to store client-side.
      this.state.user = res.data.user;
      this.state.isAuthenticated = true;
      this.notify();
    }
    return {
      success: res.success,
      message: res.message || (res.success ? "ورود موفقیت‌آمیز بود" : res.error || "اطلاعات ورود نامعتبر است"),
    };
  }

  async register(data: {
    phone: string;
    password?: string;
    firstName?: string;
    lastName?: string;
    role?: UserRole;
  }): Promise<{ success: boolean; message: string }> {
    const res = await apiService.post<{ user: User }>("/auth/register", data);
    if (res.success && res.data) {
      // Session is an HttpOnly cookie — no token to store client-side.
      this.state.user = res.data.user;
      this.state.isAuthenticated = true;
      this.notify();
      loggerService.info("User registered", { userId: res.data.user.id });
    }
    return {
      success: res.success,
      message: res.message || (res.success ? "ثبت‌نام با موفقیت انجام شد" : res.error || "خطا در ثبت‌نام"),
    };
  }

  async logout(): Promise<void> {
    await apiService.post("/auth/logout").catch(() => {});
    apiService.setToken(null);
    this.state.user = null;
    this.state.isAuthenticated = false;
    this.notify();
    loggerService.info("User logged out");
  }

  hasPermission(requiredRoles: UserRole[]): boolean {
    if (!this.state.user) return false;
    if (requiredRoles.includes("guest")) return true;
    return requiredRoles.includes(this.state.user.role);
  }

  isRole(role: UserRole): boolean {
    return this.state.user?.role === role;
  }

  async updateProfile(data: Partial<User>): Promise<{ success: boolean }> {
    const res = await apiService.patch<User>("/auth/profile", data);
    if (res.success && res.data) {
      this.state.user = { ...this.state.user!, ...res.data };
      this.notify();
      return { success: true };
    }
    return { success: false };
  }

  // ── P10: recovery codes / TOTP / sessions ────────────────────────────────

  /** How many usable recovery codes remain (never the codes themselves). */
  async getRecoveryCodesStatus(): Promise<{ success: boolean; activeCount?: number; error?: string }> {
    const res = await apiService.get<{ activeCount: number }>("/auth/recovery/generate");
    return {
      success: res.success,
      activeCount: res.data?.activeCount,
      error: res.error,
    };
  }

  /** Generates a fresh set of single-use codes — shown ONCE. */
  async generateRecoveryCodes(): Promise<{ success: boolean; codes?: string[]; message?: string }> {
    const res = await apiService.post<{ codes: string[] }>("/auth/recovery/generate");
    return {
      success: res.success,
      codes: res.data?.codes,
      message: res.message || res.error,
    };
  }

  /** Login with a backup recovery code (mirrors verifyOtp incl. session state). */
  async loginWithRecoveryCode(
    phone: string,
    code: string,
    totp?: string
  ): Promise<{ success: boolean; message: string; user?: User }> {
    const res = await apiService.post<{ user: User }>("/auth/recovery/verify", {
      phone,
      code,
      ...(totp ? { totp } : {}),
    });
    if (res.success && res.data) {
      this.state.user = res.data.user;
      this.state.isAuthenticated = true;
      this.notify();
      loggerService.info("User authenticated via recovery code", { userId: res.data.user.id });
    }
    return {
      success: res.success,
      message: res.message || (res.success ? "ورود موفقیت‌آمیز بود" : res.error || "کد نامعتبر است"),
      user: res.data?.user,
    };
  }

  /** Starts staff TOTP enrollment — returns the one-time secret + otpauth URL. */
  async enrollTotp(
    label?: string
  ): Promise<{ success: boolean; secret?: string; otpauthUrl?: string; message?: string }> {
    const res = await apiService.post<{ secret: string; otpauthUrl: string }>("/auth/totp/enroll", {
      ...(label ? { label } : {}),
    });
    return {
      success: res.success,
      secret: res.data?.secret,
      otpauthUrl: res.data?.otpauthUrl,
      message: res.message || res.error,
    };
  }

  /** Confirms a TOTP code (activates a pending enrollment; tests an active one). */
  async verifyTotp(token: string): Promise<{ success: boolean; message?: string }> {
    const res = await apiService.post("/auth/totp/verify", { token });
    return { success: res.success, message: res.message || res.error };
  }

  /** Lists the current user's sessions (all devices). */
  async listSessions(): Promise<{ success: boolean; sessions?: SessionDevice[]; error?: string }> {
    const res = await apiService.get<SessionDevice[]>("/auth/sessions");
    return { success: res.success, sessions: res.data, error: res.error };
  }

  /** Revokes ANOTHER of the user's sessions (current cannot self-revoke here). */
  async revokeSession(id: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const res = await apiService.post(`/auth/sessions/${id}/revoke`);
    return { success: res.success, message: res.message, error: res.error };
  }
}

export interface SessionDevice {
  id: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  isCurrent: boolean;
}

export const authService = new AuthService();
