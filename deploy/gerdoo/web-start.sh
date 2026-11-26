#!/usr/bin/env sh
set -eu
bad() {
  reason="${1:-runtime_configuration}"
  case "$reason" in *[!a-z0-9_]* ) reason=runtime_configuration ;; esac
  printf '{"component":"web","event":"startup_blocked","reason":"%s"}\n' "$reason" >&2
  exit 2
}

[ "${NODE_ENV:-}" = production ] || bad runtime_node_env_invalid
[ "${CONTEXT:-}" = production ] || bad runtime_context_invalid
[ "${KARIXO_GERDOO:-}" = true ] || bad gerdoo_marker_missing
image_release_sha="$(cat /app/image-release-sha 2>/dev/null)" || bad image_release_sha_missing
printf '%s' "$image_release_sha" | grep -Eq '^[a-f0-9]{40}$' || bad image_release_sha_invalid
if [ -n "${KARIXO_RELEASE_SHA:-}" ] && [ "$KARIXO_RELEASE_SHA" != "$image_release_sha" ]; then
  bad release_sha_override_mismatch
fi
KARIXO_RELEASE_SHA="$image_release_sha"
export KARIXO_RELEASE_SHA

[ "${DATABASE_SSL:-}" = verify-full ] || bad database_tls_must_be_verify_full
[ -n "${DATABASE_URL:-}" ] || bad database_url_missing
[ -z "${MIGRATION_DATABASE_URL:-}" ] || bad migration_url_must_not_be_in_web
[ "${NODE_TLS_REJECT_UNAUTHORIZED:-}" != 0 ] || bad node_tls_verification_disabled
[ "${E2E_ALLOW_TEST_AUTH:-}" != true ] && [ "${ALLOW_TEST_AUTH:-}" != true ] || bad test_auth_flag_enabled
case "${STORAGE_PROVIDER:-}" in s3|arvan) ;; *) bad storage_provider_invalid ;; esac
[ "${CHAT_MINIO_UPLOADS:-}" != true ] || bad chat_minio_uploads_must_be_disabled
[ -n "${KARIXO_CLAMD_HOST:-}" ] || bad clamd_host_missing
[ "${OTP_PROVIDER:-}" != mock ] || bad otp_mock_provider_forbidden
[ "${PAYMENT_GATEWAY:-}" != mock ] || bad payment_mock_gateway_forbidden

# This checker prints issue codes only; it never prints keys, passwords or hashes.
node scripts/check-managed-auth.mjs || bad managed_auth_configuration_invalid

node --input-type=module -e '
  import { managedPgConfig } from "./scripts/managed-postgres.mjs";
  import { parseManagedTargetId, matchesManagedEndpoint } from "./scripts/managed-target.mjs";
  const fail = (reason) => {
    console.error(JSON.stringify({ component: "web", event: "configuration_check_failed", reason }));
    process.exit(1);
  };
  const e = process.env;
  let site;
  try { site = new URL(e.NEXT_PUBLIC_SITE_URL); } catch { fail("site_url_invalid"); }
  if (site.protocol !== "https:") fail("site_url_must_use_https");

  const endpointValue = e.STORAGE_PROVIDER === "s3" ? e.KARIXO_S3_ENDPOINT : e.ARVAN_S3_ENDPOINT;
  let storage;
  try { storage = new URL(endpointValue); } catch { fail("storage_endpoint_invalid"); }
  const privateGerdooMinio = e.STORAGE_PROVIDER === "s3" && e.KARIXO_GERDOO === "true" &&
    storage.protocol === "http:" && storage.port === "9000" &&
    storage.hostname.toLowerCase().endsWith(".svc.cluster.local") &&
    storage.hostname.toLowerCase().split(".").length >= 5 &&
    storage.pathname === "/" && !storage.search && !storage.hash &&
    !storage.username && !storage.password;
  const publicHttpsStorage = storage.protocol === "https:" && storage.port === "";
  if (!privateGerdooMinio && !publicHttpsStorage) fail("storage_endpoint_must_use_https");
  if (storage.origin === site.origin) fail("storage_endpoint_must_differ_from_site_origin");

  let db;
  try { db = managedPgConfig(e.DATABASE_URL); } catch { fail("database_url_invalid"); }
  if (["localhost","127.0.0.1","::1","0.0.0.0"].includes(db.host)) fail("database_host_must_be_remote");
  if (!/^[a-f0-9]{40}$/.test(e.KARIXO_RELEASE_SHA ?? "")) fail("release_sha_invalid");
  const target = parseManagedTargetId(e.KARIXO_MANAGED_TARGET_ID);
  if (!target) fail("managed_target_id_invalid");
  if (!matchesManagedEndpoint(db,e.KARIXO_MANAGED_TARGET_ENDPOINT)) fail("managed_target_endpoint_mismatch");
' || bad runtime_endpoint_validation_failed

exec node node_modules/next/dist/bin/next start -H 0.0.0.0
