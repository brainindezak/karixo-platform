import { AwsClient } from "aws4fetch";
import { bucketForFolder } from "./storage-provider";
import type { StorageProvider, UploadInput, UploadResult } from "./storage-provider";

const pattern = /^([a-z0-9_-]{1,40})\/(?:arvan|s3)\/v1\/[a-f0-9]{32}\.(jpg|png|webp|gif|pdf)$/;
const types: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf" };
const usage = { avatars: "PROFILE", portfolios: "PORTFOLIO", attachments: "REQUESTS", chat: "CHAT", documents: "VERIFICATION" } as const;
export type ArvanUsage = (typeof usage)[keyof typeof usage];
type Env = Record<string, string | undefined>;

function purpose(key: string, bucket?: string): ArvanUsage | undefined {
  const folder = pattern.exec(key)?.[1];
  if (!folder || bucketForFolder(folder) !== bucket) return;
  if (folder === "chat") return bucket === "documents" ? "CHAT" : undefined;
  if (bucket === "documents" || bucket === "attachments" || bucket === "avatars" || bucket === "portfolios") return usage[bucket];
}
export function isPrivateS3Key(key: string) { return pattern.test(key); }
export function isArvanKey(key: string) { return isPrivateS3Key(key) && key.split('/')[1] === 'arvan'; }
export function isManagedS3Key(key: string) { return isPrivateS3Key(key) && key.split('/')[1] === 's3'; }
export function isS3WriteProvider(value: string | undefined) { return value === 's3' || value === 'arvan'; }

function config(env: Env, name: ArvanUsage, prefix: "ARVAN_S3" | "KARIXO_S3") {
  const endpoint = new URL(env[\`\${prefix}_ENDPOINT\`] ?? "");
  const bucket = env[\`\${prefix}_\${name}_BUCKET\`];
  const accessKeyId = env[\`\${prefix}_\${name}_ACCESS_KEY\`];
  const secretAccessKey = env[\`\${prefix}_\${name}_SECRET_KEY\`];
  const region = env[\`\${prefix}_REGION\`];
  const hostname = endpoint.hostname.toLowerCase();
  const validHostname = /^[a-z0-9-]+(?:\\.[a-z0-9-]+)+$/i.test(hostname) &&
    /[a-z]/i.test(hostname.split(".").at(-1) ?? "") && !hostname.endsWith(".localhost");
  // The only plaintext exception is the private Gerdoo MinIO service DNS.
  // Never allow arbitrary HTTP endpoints or expose this origin in browser URLs.
  const privateGerdooMinio = prefix === "KARIXO_S3" &&
    env.KARIXO_GERDOO === "true" && env.STORAGE_PROVIDER === "s3" &&
    endpoint.protocol === "http:" && endpoint.port === "9000" &&
    hostname.endsWith(".svc.cluster.local") && hostname.split(".").length >= 5;
  const publicHttpsEndpoint = endpoint.protocol === "https:" && endpoint.port === "";
  if (!(publicHttpsEndpoint || privateGerdooMinio) || endpoint.pathname !== "/" || endpoint.search || endpoint.hash ||
      endpoint.username || endpoint.password || !validHostname ||
      (env.NEXT_PUBLIC_SITE_URL && endpoint.origin === new URL(env.NEXT_PUBLIC_SITE_URL).origin) ||
      !bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !accessKeyId || !secretAccessKey ||
      !region || !/^[a-z0-9-]{1,40}$/.test(region)) return null;
  if (Object.values(usage).some((other) => other !== name && env[\`\${prefix}_\${other}_BUCKET\`] === bucket)) return null;
  return {
    root: \`\${endpoint.origin}/\${bucket}\`,
    privateEndpoint: privateGerdooMinio,
    client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region, retries: 0 }),
  };
}

export class ArvanS3Provider implements StorageProvider {
  constructor(private env: Env = process.env, readonly name: "arvan" | "s3" = "arvan") {}

  private owns(key: string) { return this.name === 's3' ? isManagedS3Key(key) : isArvanKey(key); }

  private connection(name: ArvanUsage) {
    try { return config(this.env, name, this.name === "s3" ? "KARIXO_S3" : "ARVAN_S3"); } catch { return null; }
  }

  async upload(input: UploadInput): Promise<UploadResult> {
    const out = { key: input.key };
    const ext = pattern.exec(input.key)?.[2];
    const name = purpose(input.key, input.bucket);
    if (!this.owns(input.key) || !ext || !name || types[ext] !== input.contentType || input.data.byteLength < 12 || input.data.byteLength > (ext === "pdf" ? 10 : 5) * 1024 * 1024) {
      return { ...out, success: false, errorCode: "invalid_file" };
    }
    const connection = this.connection(name);
    if (!connection) return { ...out, success: false, errorCode: "provider_unavailable" };
    try {
      const response = await connection.client.fetch(`${connection.root}/${input.key}`, {
        method: "PUT", signal: AbortSignal.timeout(8_000), redirect: "error", cache: "no-store", body: input.data as BodyInit,
        headers: { "Content-Type": types[ext], "Content-Disposition": ext === "pdf" ? 'attachment; filename="document.pdf"' : "inline",
          "Cache-Control": "private, no-store", "If-None-Match": "*" },
      });
      await response.body?.cancel();
      return { ...out, success: response.ok, errorCode: response.ok ? "none" : response.status === 403 ? "permission_denied" : "provider_timeout" };
    } catch { return { ...out, success: false, errorCode: "provider_timeout" }; }
  }

  /**
   * Read a registered object through the server so a private Gerdoo MinIO
   * service URL and SigV4 query are never sent to a browser.
   */
  async getObject(key: string, bucket: string | undefined, expectedBytes: number): Promise<Uint8Array | null> {
    const name = purpose(key, bucket);
    const connection = name ? this.connection(name) : null;
    if (!this.owns(key) || !connection || !Number.isSafeInteger(expectedBytes) ||
        expectedBytes < 12 || expectedBytes > 10 * 1024 * 1024) return null;
    const signal = AbortSignal.timeout(12_000);
    try {
      const response = await connection.client.fetch(\`\${connection.root}/\${key}\`, {
        method: "GET", signal, redirect: "error", cache: "no-store",
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        return null;
      }
      const declaredLength = response.headers.get("content-length");
      if (declaredLength !== null && (!/^\\d+$/.test(declaredLength) || Number(declaredLength) !== expectedBytes)) {
        await response.body.cancel();
        return null;
      }
      const out = new Uint8Array(expectedBytes);
      const reader = response.body.getReader();
      let position = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return position === expectedBytes ? out : null;
          if (position + value.byteLength > expectedBytes) {
            await reader.cancel();
            return null;
          }
          out.set(value, position);
          position += value.byteLength;
        }
      } finally {
        reader.releaseLock();
      }
    } catch {
      return null;
    }
  }

  async getSignedUrl(key: string, ttl = 60, bucket?: string): Promise<string | null> {
    const name = purpose(key, bucket);
    const connection = name ? this.connection(name) : null;
    if (!this.owns(key) || !connection || connection.privateEndpoint || !Number.isSafeInteger(ttl) || ttl < 1 || ttl > 60) return null;
    try {
      return (await connection.client.sign(`${connection.root}/${key}?X-Amz-Expires=${ttl}`, { method: "GET", aws: { signQuery: true } })).url;
    } catch { return null; }
  }

  private staging(key: string, bucket: string) {
    const name = this.owns(key) ? purpose(key, bucket) : undefined;
    const connection = name ? this.connection(name) : null;
    return connection && { ...connection, url: `${connection.root}/quarantine/v1/${key}` };
  }

  async signStagedUpload(key: string, bucket: string, type: string, size: number, digest: string) {
    const staging = this.staging(key, bucket);
    // Direct browser upload cannot reach a private cluster-only endpoint.
    if (!staging || staging.privateEndpoint || types[pattern.exec(key)?.[2] ?? ""] !== type ||
        !Number.isSafeInteger(size) || size < 12 || size > (type === 'application/pdf' ? 10 : 5) * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(digest)) return null;
    const headers = { 'Content-Type': type, 'Content-Length': String(size), 'If-None-Match': '*', 'x-amz-content-sha256': digest };
    const signed = await staging.client.sign(`${staging.url}?X-Amz-Expires=60`, { method: 'PUT', headers, aws: { signQuery: true, allHeaders: true } });
    // Browsers generate Content-Length for the exact Blob provided to fetch.
    return { url: signed.url, headers: { 'Content-Type': type, 'If-None-Match': '*', 'x-amz-content-sha256': digest } };
  }

  async readStagedUpload(key: string, bucket: string, bytes: number): Promise<Uint8Array | null> {
    const staging = this.staging(key, bucket);
    if (!staging || !Number.isSafeInteger(bytes) || bytes < 12 || bytes > 10 * 1024 * 1024) return null;
    const response = await staging.client.fetch(staging.url, { method: 'GET', signal: AbortSignal.timeout(8_000), redirect: 'error', cache: 'no-store' });
    if (!response.ok || !response.body || response.headers.get('content-length') !== String(bytes)) { await response.body?.cancel(); return null; }
    const out = new Uint8Array(bytes);
    let position = 0;
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return position === bytes ? out : null;
        if (position + value.byteLength > bytes) { await reader.cancel(); return null; }
        out.set(value, position); position += value.byteLength;
      }
    } finally { reader.releaseLock(); }
  }

  /** Bucket metadata only. Anonymous GET/PUT and policy/ACL require deployment acceptance. */
  async ready(names: ArvanUsage[] = ["PROFILE", "PORTFOLIO", "REQUESTS", "CHAT"]) {
    const checks = await Promise.all(names.map(async (name) => {
      const c = this.connection(name);
      if (!c) return false;
      try { return (await c.client.fetch(c.root, { method: "HEAD", signal: AbortSignal.timeout(2_000), redirect: "error" })).ok; }
      catch { return false; }
    }));
    return checks.every(Boolean);
  }

  async delete() { return { success: false, errorCode: "permission_denied" as const }; }
  getPublicUrl() { return null; }
}

export function configuredS3Provider() {
  return new ArvanS3Provider(process.env, process.env.STORAGE_PROVIDER === 's3' ? 's3' : 'arvan');
}
