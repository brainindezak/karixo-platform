// ─── KARIXO STORAGE PROVIDER INTERFACE ─────────────────────────────────────
// Integration seam for object storage. Upload endpoints go through the
// storage service (not implemented in this mission — the interface is the
// readiness contract). Future providers: Cloudflare R2, S3-compatible, …
//
// Contract supports everything a real object store needs:
//   - upload (with optional content type / visibility)
//   - delete
//   - signed URL generation (private objects)
//   - public URL resolution

export type StorageErrorCode =
  | "none"
  | "provider_unavailable"
  | "provider_timeout"
  | "invalid_file"
  | "not_found"
  | "permission_denied"
  | "unknown";

export interface UploadInput {
  /** Logical key/path (e.g. "requests/req_001/attachment.pdf"). */
  key: string;
  data: Buffer | Uint8Array;
  contentType?: string;
  /** Whether the object is publicly readable. */
  public?: boolean;
}

export interface UploadResult {
  success: boolean;
  /** The object key. */
  key: string;
  /** Public URL when the object is public. */
  publicUrl?: string;
  errorCode?: StorageErrorCode;
}

export interface StorageProvider {
  readonly name: string;
  upload(input: UploadInput): Promise<UploadResult>;
  delete(key: string): Promise<{ success: boolean; errorCode?: StorageErrorCode }>;
  /** Generates a time-limited signed URL for private objects. */
  getSignedUrl?(key: string, expiresInSeconds?: number): Promise<string | null>;
  /** Resolves the public URL for a key. */
  getPublicUrl?(key: string): string | null;
}

/**
 * Mock provider — no-op success for development. Files are not actually
 * persisted; the interface is the integration contract.
 */
export class MockStorageProvider implements StorageProvider {
  readonly name = "mock";

  async upload(input: UploadInput): Promise<UploadResult> {
    return {
      success: true,
      key: input.key,
      publicUrl: input.public ? `/mock-storage/${input.key}` : undefined,
      errorCode: "none",
    };
  }

  async delete(key: string): Promise<{ success: boolean; errorCode?: StorageErrorCode }> {
    return { success: true, errorCode: "none" };
  }

  async getSignedUrl(key: string, expiresInSeconds = 3600): Promise<string | null> {
    return `/mock-storage/${key}?signed=1&expires=${expiresInSeconds}`;
  }

  getPublicUrl(key: string): string | null {
    return `/mock-storage/${key}`;
  }
}
