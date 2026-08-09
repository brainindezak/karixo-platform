// ─── KARIXO API SERVICE ────────────────────────────────────────────────────
// Centralized API communication layer. All frontend data access goes through here.
// In production, this communicates with real backend. In dev, uses mock data.

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";
const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK_API === "true";

interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  cache?: RequestCache;
  timeout?: number;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  status: number;
}

class ApiService {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (typeof window !== "undefined") {
      if (token) {
        localStorage.setItem("karixo_token", token);
      } else {
        localStorage.removeItem("karixo_token");
      }
    }
  }

  getToken(): string | null {
    if (this.token) return this.token;
    if (typeof window !== "undefined") {
      this.token = localStorage.getItem("karixo_token");
    }
    return this.token;
  }

  async request<T = unknown>(
    endpoint: string,
    options: ApiOptions = {}
  ): Promise<ApiResponse<T>> {
    const { method = "GET", body, headers = {}, timeout = 15000 } = options;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const token = this.getToken();
      const finalHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...headers,
      };

      if (token) {
        finalHeaders["Authorization"] = `Bearer ${token}`;
      }

      const response = await fetch(`${API_BASE}${endpoint}`, {
        method,
        headers: finalHeaders,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        return {
          success: false,
          error: data?.error || `خطای ${response.status}`,
          message: data?.message || "خطایی رخ داده است",
          status: response.status,
        };
      }

      return {
        success: true,
        data: data as T,
        message: data?.message,
        status: response.status,
      };
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (err instanceof DOMException && err.name === "AbortError") {
        return {
          success: false,
          error: "TIMEOUT",
          message: "زمان درخواست به پایان رسید. لطفا دوباره تلاش کنید.",
          status: 408,
        };
      }
      return {
        success: false,
        error: "NETWORK_ERROR",
        message: "خطا در ارتباط با سرور. اتصال اینترنت خود را بررسی کنید.",
        status: 0,
      };
    }
  }

  // Convenience methods
  async get<T = unknown>(endpoint: string, options?: ApiOptions) {
    return this.request<T>(endpoint, { ...options, method: "GET" });
  }

  async post<T = unknown>(endpoint: string, body?: unknown, options?: ApiOptions) {
    return this.request<T>(endpoint, { ...options, method: "POST", body });
  }

  async put<T = unknown>(endpoint: string, body?: unknown, options?: ApiOptions) {
    return this.request<T>(endpoint, { ...options, method: "PUT", body });
  }

  async patch<T = unknown>(endpoint: string, body?: unknown, options?: ApiOptions) {
    return this.request<T>(endpoint, { ...options, method: "PATCH", body });
  }

  async delete<T = unknown>(endpoint: string, options?: ApiOptions) {
    return this.request<T>(endpoint, { ...options, method: "DELETE" });
  }
}

export const apiService = new ApiService();
export type { ApiResponse, ApiOptions };
