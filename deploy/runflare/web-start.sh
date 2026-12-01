#!/usr/bin/env sh
# ─── KARIXO WEB ENTRYPOINT (Runflare Docker service) ────────────────────────
# This is the container command for a Runflare *Docker* service. It is NOT the
# Gerdoo release contract (deploy/gerdoo/web-start.sh) — that one enforces a
# four-role database topology (enrolled migration role, storage, clamd, managed
# target markers) and refuses to boot without them.
#
# Order matters here:
#   1. Bounded preflight (scripts/startup-check.mjs) — one JSON line per fact,
#      never a secret. A configuration mistake stops the container now, with a
#      machine-readable reason code, instead of producing a 500 loop.
#   2. `next start` on 0.0.0.0 and the port the platform routes to.
#
# No migration and no reference-data write happens here: that is the deploy
# command (`node scripts/release-runflare.mjs`), which runs once per deployment
# and is visible in the deploy log. Starting a container must never mutate a
# database, and a container restart must never depend on one.
set -eu

# Release hooks may receive the deploy-only credential in the service context.
# Never pass it to the web process (including NEXT's child environment).
unset MIGRATION_DATABASE_URL || true

PORT="${PORT:-3000}"
HOSTNAME="${HOSTNAME:-0.0.0.0}"
export PORT HOSTNAME

# Bounded log line: version facts only, nothing derived from the environment
# except the port the platform assigned.
printf '{"component":"web","event":"starting","port":"%s","node":"%s"}\n' "$PORT" "$(node -v)"

node scripts/startup-check.mjs

# `exec` matters: PID 1 must be Next itself so the platform's SIGTERM reaches it
# directly and in-flight requests drain during the stop grace period.
exec node node_modules/next/dist/bin/next start --hostname "$HOSTNAME" --port "$PORT"
