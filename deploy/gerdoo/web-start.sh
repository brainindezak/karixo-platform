#!/usr/bin/env sh
set -eu
bad() { printf '%s\n' '{"component":"web","event":"startup_blocked","reason":"runtime_configuration"}' >&2; exit 2; }
[ "${NODE_ENV:-}" = production ] && [ "${CONTEXT:-}" = production ] && [ "${KARIXO_GERDOO:-}" = true ] || bad
image_release_sha="$(cat /app/image-release-sha 2>/dev/null)" || bad
printf '%s' "$image_release_sha" | grep -Eq '^[a-f0-9]{40}$' || bad
if [ -n "${KARIXO_RELEASE_SHA:-}" ] && [ "$KARIXO_RELEASE_SHA" != "$image_release_sha" ]; then bad; fi
KARIXO_RELEASE_SHA="$image_release_sha"
export KARIXO_RELEASE_SHA
[ "${DATABASE_SSL:-}" = verify-full ] && [ -n "${DATABASE_URL:-}" ] && [ -z "${MIGRATION_DATABASE_URL:-}" ] || bad
[ "${NODE_TLS_REJECT_UNAUTHORIZED:-}" != 0 ] && [ "${E2E_ALLOW_TEST_AUTH:-}" != true ] && [ "${ALLOW_TEST_AUTH:-}" != true ] || bad
case "${STORAGE_PROVIDER:-}" in s3|arvan) ;; *) bad ;; esac
[ "${CHAT_MINIO_UPLOADS:-}" != true ] && [ -n "${KARIXO_CLAMD_HOST:-}" ] || bad
[ "${OTP_PROVIDER:-}" != mock ] && [ "${PAYMENT_GATEWAY:-}" != mock ] || bad
# The image is built without runtime credentials. Validate the actual injected
# authentication secrets and RP origin before accepting any traffic.
node scripts/check-managed-auth.mjs > /dev/null || bad
node --input-type=module -e '
  import { managedPgConfig } from "./scripts/managed-postgres.mjs";
  import { parseManagedTargetId, matchesManagedEndpoint } from "./scripts/managed-target.mjs";
  try {
    const e = process.env;
    const u = new URL(e.NEXT_PUBLIC_SITE_URL);
    const s3 = new URL(e.STORAGE_PROVIDER === "s3" ? e.KARIXO_S3_ENDPOINT : e.ARVAN_S3_ENDPOINT);
    const db = managedPgConfig(e.DATABASE_URL);
    if (["localhost","127.0.0.1","::1","0.0.0.0"].includes(db.host) || s3.origin === u.origin || s3.protocol !== "https:" || u.protocol !== "https:" ||
        !/^[a-f0-9]{40}$/.test(e.KARIXO_RELEASE_SHA ?? "") || !parseManagedTargetId(e.KARIXO_MANAGED_TARGET_ID) ||
        !matchesManagedEndpoint(db,e.KARIXO_MANAGED_TARGET_ENDPOINT)) process.exit(1);
  } catch { process.exit(1); }
' || bad
exec node node_modules/next/dist/bin/next start -H 0.0.0.0
