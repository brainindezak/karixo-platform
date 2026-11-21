#!/usr/bin/env bash
# Private Unix-socket PostgreSQL only. Scrub environment; no HTTP or external DB.
set -euo pipefail
umask 077
[[ $# -ge 1 && $# -le 2 && $(id -u) != 0 ]] || { echo 'Usage (non-root): bash scripts/tests/run-local-identity.sh <postgres-bin-directory> [--browser]' >&2; exit 2; }
[[ $# -eq 1 || "$2" == "--browser" ]] || exit 2
bin=$(realpath -- "$1")
for executable in initdb pg_ctl postgres; do [[ -x "$bin/$executable" ]]; done
cd -- "$(dirname -- "$0")/../.."
if [[ $# -eq 2 ]]; then
  for envfile in .env .env.local .env.production .env.production.local; do
    [[ ! -e "$envfile" && ! -L "$envfile" ]] || { echo 'Browser fixture forbids dotenv files' >&2; exit 2; }
  done
  [[ -f .next/BUILD_ID ]] || { echo 'Run offline hosted build before browser test' >&2; exit 2; }
fi
work=$(mktemp -d /tmp/karixo-identity-fixture.XXXXXXXX)
clean() { env -i PATH="$PATH" HOME="$work/home" LC_ALL=C LD_LIBRARY_PATH="${LD_LIBRARY_PATH:-}" "$@"; }
cleanup() {
  if [[ -f "$work/db/postmaster.pid" ]]; then clean "$bin/pg_ctl" -D "$work/db" -w -t 10 -m fast stop >/dev/null; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -m 700 "$work/sock" "$work/home"
clean "$bin/initdb" -D "$work/db" -U identity_test --auth-local=trust --auth-host=scram-sha-256 --no-locale --encoding=UTF8 > /dev/null
clean "$bin/pg_ctl" -D "$work/db" -l "$work/pg.log" -w -t 20 \
  -o "-c listen_addresses='' -c unix_socket_directories=$work/sock -c unix_socket_permissions=0700" start > /dev/null
dsn="postgresql://identity_test@localhost/postgres?host=$work/sock"
clean DATABASE_URL="$dsn" node scripts/migrate.mjs > "$work/migrate.log" 2>&1 || { tail -30 "$work/migrate.log" >&2; exit 1; }
clean NODE_ENV=test DATABASE_URL="$dsn" node --import tsx --test src/tests/identity-pilot.test.ts src/tests/identity-assurance.test.ts
clean NODE_ENV=test DATABASE_URL="$dsn" IDENTITY_FIXTURE_SOCKET="$work/sock" node --import tsx --test scripts/tests/identity-pg.ts
if [[ $# -eq 2 ]]; then
  clean openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
    -addext subjectAltName=DNS:localhost,IP:127.0.0.1 \
    -keyout "$work/browser-key.pem" -out "$work/browser-cert.pem" >/dev/null 2>&1
  clean DATABASE_URL="$dsn" IDENTITY_FIXTURE_SOCKET="$work/sock" IDENTITY_TEST_BROWSER="${IDENTITY_TEST_BROWSER:-chromium}" IDENTITY_TEST_CHROMIUM="${IDENTITY_TEST_CHROMIUM:-}" \
    PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}" node --import tsx scripts/tests/identity-browser.mts
fi
