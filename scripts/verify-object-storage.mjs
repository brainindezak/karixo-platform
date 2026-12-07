#!/usr/bin/env node
// Karixo object-storage contract verifier.
//
// Usage:
//   npm run verify:storage
//   npm run verify:storage -- --dry-run
//
// Required env (same names the app reads):
//   STORAGE_PROVIDER=arvan  -> ARVAN_S3_*      (native ArvanCloud namespace)
//   STORAGE_PROVIDER=s3     -> KARIXO_S3_*    (generic S3-compatible namespace)
//
// The script never prints access keys, secret keys, signed URLs, or file bytes.
// It writes five tiny PNG probes (one per purpose bucket). If DeleteObject is
// correctly denied, it cannot remove them; they are harmless and identifiable
// by the `_karixo_verify` object name prefix.

import { randomBytes } from "node:crypto";

const USAGES = [
  { name: "PROFILE", folder: "avatars" },
  { name: "PORTFOLIO", folder: "portfolios" },
  { name: "REQUESTS", folder: "requests" },
  { name: "CHAT", folder: "chat" },
  { name: "VERIFICATION", folder: "verification" },
];

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

const provider = (process.env.STORAGE_PROVIDER || "").trim().toLowerCase();
const prefix = provider === "arvan" ? "ARVAN_S3" : provider === "s3" ? "KARIXO_S3" : null;
const namespace = provider === "s3" ? "s3" : "arvan";
const dryRun = process.argv.includes("--dry-run");

const results = [];
function record(level, usage, check, detail) {
  results.push({ level, usage, check, detail: detail ? String(detail).slice(0, 300) : "" });
  const suffix = detail ? ` — ${String(detail).slice(0, 300)}` : "";
  console.log(`[${level}] ${usage.padEnd(12)} ${check}${suffix}`);
}

function parseEndpoint(raw) {
  try {
    const url = new URL(raw || "");
    if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash ||
        url.username || url.password || url.port) return null;
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)) return null;
    if (!/[a-z]/i.test(url.hostname.split(".").at(-1) || "")) return null;
    if (url.hostname.endsWith(".localhost")) return null;
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (site) {
      try { if (url.origin === new URL(site).origin) return null; } catch { /* ignore malformed public URL */ }
    }
    return url.origin;
  } catch {
    return null;
  }
}

function loadConfig() {
  if (!prefix) return { errors: ["STORAGE_PROVIDER must be exactly `arvan` or `s3`."] };
  const endpoint = parseEndpoint(process.env[`${prefix}_ENDPOINT`]);
  const region = (process.env[`${prefix}_REGION`] || "").trim();
  const errors = [];
  if (!endpoint) errors.push(`${prefix}_ENDPOINT must be an HTTPS origin with no path, port, query, or credentials.`);
  if (!/^[a-z0-9-]{1,40}$/.test(region)) errors.push(`${prefix}_REGION is missing or invalid.`);

  const usages = USAGES.map(({ name, folder }) => {
    const bucket = (process.env[`${prefix}_${name}_BUCKET`] || "").trim();
    const accessKey = (process.env[`${prefix}_${name}_ACCESS_KEY`] || "").trim();
    const secretKey = (process.env[`${prefix}_${name}_SECRET_KEY`] || "").trim();
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
      errors.push(`${prefix}_${name}_BUCKET is missing or invalid (lowercase letters, digits, hyphen; 3-63 chars).`);
    }
    if (!accessKey || !secretKey) errors.push(`${prefix}_${name}_ACCESS_KEY / _SECRET_KEY is missing.`);
    return { name, folder, bucket, accessKey, secretKey };
  });

  const seen = new Map();
  for (const usage of usages) {
    if (!usage.bucket) continue;
    if (seen.has(usage.bucket)) errors.push(`Bucket reuse rejected: ${usage.bucket} is used by ${seen.get(usage.bucket)} and ${usage.name}.`);
    else seen.set(usage.bucket, usage.name);
  }
  return { endpoint, region, usages, errors };
}

function errorCode(body) {
  const code = /<Code>([^<]{1,80})<\/Code>/.exec(body)?.[1];
  const message = /<Message>([^<]{1,120})<\/Message>/.exec(body)?.[1];
  return [code, message].filter(Boolean).join(": ") || undefined;
}

async function main() {
  const config = loadConfig();
  if (!config.endpoint || config.errors.length) {
    for (const error of config.errors) record("FAIL", "config", "validation", error);
    console.log(`\nStorage config is invalid. ${results.length} problem(s). No network calls were made.`);
    process.exitCode = 1;
    return;
  }

  console.log(`Provider: ${provider} (${prefix}_*)`);
  console.log(`Endpoint: ${config.endpoint}`);
  console.log(`Region: ${config.region}`);
  for (const usage of config.usages) {
    console.log(`  ${usage.name.padEnd(12)} bucket=${usage.bucket} credentials=set (not displayed)`);
  }
  console.log("");

  if (dryRun) {
    record("PASS", "config", "dry-run contract", "5 distinct buckets, HTTPS origin, keys present; no network calls made.");
    console.log("\nDry run complete. Remove --dry-run to test the live provider.");
    return;
  }

  let AwsClient;
  try {
    ({ AwsClient } = await import("aws4fetch"));
  } catch {
    console.log("FAIL: aws4fetch is not installed. Run `npm ci` first.");
    process.exitCode = 1;
    return;
  }

  const clients = new Map(config.usages.map((usage) => [usage.name, new AwsClient({
    accessKeyId: usage.accessKey,
    secretAccessKey: usage.secretKey,
    service: "s3",
    region: config.region,
    retries: 0,
  })]));

  for (const usage of config.usages) {
    const client = clients.get(usage.name);
    const root = `${config.endpoint}/${usage.bucket}`;
    const token = randomBytes(16).toString("hex");
    const key = `${usage.folder}/${namespace}/v1/${token}.png`;
    const objectUrl = `${root}/${key}`;
    let uploadedKey = null;
    let conditionalPut = true;

    // 1) Bucket readability. The app's readiness probe uses HEAD bucket, which
    // requires ListBucket/HeadBucket permission; without it the app health is red.
    try {
      const response = await client.fetch(root, {
        method: "HEAD",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      if (response.ok) record("PASS", usage.name, "HEAD bucket");
      else record("FAIL", usage.name, "HEAD bucket", `HTTP ${response.status}; grant scoped ListBucket or the app readiness probe will fail.`);
    } catch (error) {
      record("FAIL", usage.name, "HEAD bucket", `${error.name}: ${error.message}`);
    }

    // 2) Conditional PUT, exactly as the upload route writes objects.
    try {
      const response = await client.fetch(objectUrl, {
        method: "PUT",
        body: PNG,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: {
          "Content-Type": "image/png",
          "Content-Disposition": "inline",
          "Cache-Control": "private, no-store",
          "If-None-Match": "*",
        },
      });
      const body = await response.text().catch(() => "");
      if (response.ok) {
        uploadedKey = key;
        record("PASS", usage.name, "conditional PUT");
      } else {
        conditionalPut = false;
        record("FAIL", usage.name, "conditional PUT", `HTTP ${response.status}${errorCode(body) ? ` (${errorCode(body)})` : ""}; app uploads use If-None-Match and will fail.`);
      }
    } catch (error) {
      conditionalPut = false;
      record("FAIL", usage.name, "conditional PUT", `${error.name}: ${error.message}`);
    }

    // 3) If the conditional header is unsupported, prove whether a plain PUT works.
    if (!conditionalPut) {
      const fallbackKey = `${usage.folder}/${namespace}/v1/${randomBytes(16).toString("hex")}.png`;
      try {
        const response = await client.fetch(`${root}/${fallbackKey}`, {
          method: "PUT",
          body: PNG,
          redirect: "error",
          signal: AbortSignal.timeout(15_000),
          headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" },
        });
        const body = await response.text().catch(() => "");
        if (response.ok) {
          uploadedKey = fallbackKey;
          record("WARN", usage.name, "unconditional PUT", "works, but the app's conditional PUT does not; do not enable uploads yet.");
        } else {
          record("FAIL", usage.name, "unconditional PUT", `HTTP ${response.status}${errorCode(body) ? ` (${errorCode(body)})` : ""}`);
        }
      } catch (error) {
        record("FAIL", usage.name, "unconditional PUT", `${error.name}: ${error.message}`);
      }
    }

    // 4) Signed GET, 60-second TTL, no redirect. Never print the signed URL.
    if (uploadedKey) {
      try {
        const signed = await client.sign(`${root}/${uploadedKey}?X-Amz-Expires=60`, {
          method: "GET",
          aws: { signQuery: true },
        });
        const response = await fetch(signed.url, {
          redirect: "manual",
          signal: AbortSignal.timeout(15_000),
          headers: { "Cache-Control": "no-store" },
        });
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (response.ok && bytes.byteLength === PNG.byteLength && Buffer.from(bytes).equals(PNG)) {
          record("PASS", usage.name, "signed GET (60s)");
        } else if (response.status >= 300 && response.status < 400) {
          record("FAIL", usage.name, "signed GET (60s)", `HTTP ${response.status} redirect; the app expects a direct 200 from the S3 origin.`);
        } else {
          record("FAIL", usage.name, "signed GET (60s)", `HTTP ${response.status}, ${bytes.byteLength} bytes, expected ${PNG.byteLength}.`);
        }
      } catch (error) {
        record("FAIL", usage.name, "signed GET (60s)", `${error.name}: ${error.message}`);
      }

      // 5) Anonymous access must never succeed.
      try {
        const response = await fetch(`${root}/${uploadedKey}`, {
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        });
        await response.body?.cancel();
        if (response.status === 403 || response.status === 404) record("PASS", usage.name, "anonymous GET denied");
        else record("FAIL", usage.name, "anonymous GET denied", `HTTP ${response.status}; the object is not private.`);
      } catch (error) {
        record("FAIL", usage.name, "anonymous GET denied", `${error.name}: ${error.message}`);
      }

      // 6) DeleteObject must be denied by the scoped policy. If it succeeds the
      // probe object is removed; the policy is too broad either way.
      try {
        const response = await client.fetch(`${root}/${uploadedKey}`, {
          method: "DELETE",
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        const body = await response.text().catch(() => "");
        if (response.status === 403) record("PASS", usage.name, "DELETE denied");
        else if (response.ok) record("FAIL", usage.name, "DELETE denied", `HTTP ${response.status}; the key can delete objects. Remove DeleteObject/DeleteObjectVersion from the machine user or add a Deny policy.`);
        else record("FAIL", usage.name, "DELETE denied", `HTTP ${response.status}${errorCode(body) ? ` (${errorCode(body)})` : ""}`);
      } catch (error) {
        record("FAIL", usage.name, "DELETE denied", `${error.name}: ${error.message}`);
      }
    } else {
      record("SKIP", usage.name, "signed GET / anonymous / delete", "no object was written.");
    }
  }

  const failures = results.filter((result) => result.level === "FAIL").length;
  const warnings = results.filter((result) => result.level === "WARN").length;
  console.log(`\nSummary: ${results.filter((r) => r.level === "PASS").length} passed, ${failures} failed, ${warnings} warning(s).`);
  if (failures) {
    console.log("Storage is NOT ready for production uploads. Do not set KARIXO_UPLOAD_SCAN_POLICY=allow-unscanned to work around this.");
    process.exitCode = 1;
  }
}

void main().catch((error) => {
  console.error(`Verifier crashed: ${error.name}: ${error.message}`);
  process.exitCode = 1;
});
