#!/usr/bin/env sh
# Run as a private release job after snapshot/restore check and explicit approval.
# Inject only MIGRATION_DATABASE_URL in apply mode; never share migration credentials with Web/Worker.
set -eu
case "${1:-}" in
  plan) exec npm run migrate:gerdoo:check ;;
  apply)
    [ "${KARIXO_ALLOW_RELEASE_MIGRATION:-}" = YES ] || { echo 'Release migration approval required' >&2; exit 2; }
    : "${MIGRATION_DATABASE_URL:?Inject the private release-only database credential}"
    DATABASE_URL="$MIGRATION_DATABASE_URL"; export DATABASE_URL; unset MIGRATION_DATABASE_URL
    npm run migrate:gerdoo:check
    exec npm run migrate:gerdoo ;;
  verify)
    unset MIGRATION_DATABASE_URL
    export CONTEXT=production KARIXO_GERDOO=true
    exec npm run build:hosted -- --check ;;
  *) echo 'Usage: sh deploy/gerdoo/release.sh plan|apply|verify' >&2; exit 2 ;;
esac
