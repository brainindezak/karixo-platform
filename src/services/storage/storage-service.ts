// ─── KARIXO STORAGE SERVICE ────────────────────────────────────────────────
// The ONLY entry point for file storage operations. Routes never touch a
// storage provider directly. Environment-driven selection (STORAGE_PROVIDER).

import type {
  StorageProvider,
  UploadInput,
  UploadResult,
  StorageErrorCode,
} from "./storage-provider";
import { isProductionRuntime } from "@/core/dev/devMode";
import { FailClosedStorageProvider, MockStorageProvider, SupabaseStorageProvider } from "./storage-provider";

import { MINIO_CHAT_PREFIX, MinioChatProvider } from "./minio-chat";

const STORAGE_TIMEOUT_MS = 15000;

function resolveProvider(): StorageProvider {
  const configured = (process.env.STORAGE_PROVIDER || "mock").trim().toLowerCase();
  switch (configured) {
    case "supabase":
      return new SupabaseStorageProvider();
    case "mock":
      return isProductionRuntime() ? new FailClosedStorageProvider() : new MockStorageProvider();
    // Unknown providers fail closed rather than silently returning fake URLs.
    default:
      return new FailClosedStorageProvider();
  }
}

class StorageService {
  private minioChat: MinioChatProvider | undefined;
  private provider: StorageProvider | null = null;

  private getProvider(key?: string): StorageProvider {
    if (key?.startsWith(MINIO_CHAT_PREFIX)) return this.minioChat ??= new MinioChatProvider();
    if (!this.provider) this.provider = resolveProvider();
    return this.provider;
  }

  get activeProviderName(): string {
    return this.getProvider().name;
  }

  private async withTimeout<T>(fn: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`storage_timeout after ${STORAGE_TIMEOUT_MS}ms`)),
        STORAGE_TIMEOUT_MS
      );
    });
    try {
      return await Promise.race([fn(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async upload(input: UploadInput): Promise<UploadResult> {
    try {
      return await this.withTimeout(() => this.getProvider(input.key).upload(input));
    } catch (err) {
      return {
        success: false,
        key: input.key,
        errorCode: (err instanceof Error && /timeout/i.test(err.message)
          ? "provider_timeout"
          : "provider_unavailable") as StorageErrorCode,
      };
    }
  }

  async delete(key: string, bucket?: string): Promise<{ success: boolean; errorCode?: StorageErrorCode }> {
    try {
      return await this.withTimeout(() => this.getProvider(key).delete(key, bucket));
    } catch {
      return { success: false, errorCode: "provider_unavailable" };
    }
  }

  async getSignedUrl(key: string, expiresInSeconds?: number, bucket?: string): Promise<string | null> {
    const provider = this.getProvider(key);
    if (!provider.getSignedUrl) return null;
    try {
      return await this.withTimeout(() => provider.getSignedUrl!(key, expiresInSeconds, bucket));
    } catch {
      return null;
    }
  }

  getPublicUrl(key: string, bucket?: string): string | null {
    return this.getProvider(key).getPublicUrl?.(key, bucket) ?? null;
  }
}

export const storageService = new StorageService();
