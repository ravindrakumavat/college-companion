#!/usr/bin/env bash
# College Companion database restore (Phase 4, D4).
#
# Usage:
#   RESTORE_DATABASE_URL=postgresql://... scripts/restore-db.sh <dump-file>
#
# SAFETY: this script refuses to restore into anything that looks
# like production. The restore drill (docs/operations.md) always
# targets a scratch Neon branch / throwaway database. A real
# production restore is a deliberate, manual operation — it requires
# --force-prod AND typing the target host to confirm.
set -euo pipefail

FORCE_PROD=0
DUMP_FILE=""
for arg in "$@"; do
  case "$arg" in
    --force-prod) FORCE_PROD=1 ;;
    *) DUMP_FILE="$arg" ;;
  esac
done

if [ -z "$DUMP_FILE" ] || [ ! -f "$DUMP_FILE" ]; then
  echo "Usage: RESTORE_DATABASE_URL=... scripts/restore-db.sh [--force-prod] <dump-file>" >&2
  exit 1
fi
if [ -z "${RESTORE_DATABASE_URL:-}" ]; then
  echo "RESTORE_DATABASE_URL is not set — refusing to guess a target." >&2
  exit 1
fi
command -v pg_restore >/dev/null || {
  echo "pg_restore not found. Install PostgreSQL client tools (version >= server)." >&2
  exit 1
}

# Extract host only (never print credentials).
TARGET_HOST="$(printf '%s' "$RESTORE_DATABASE_URL" | sed -E 's#^[a-z]+://[^@]*@([^/:?]+).*#\1#')"

# Production guards: the live Neon endpoint is the pooled host
# without a branch suffix; scratch branches get their own endpoint
# ids. We cannot enumerate prod exactly here, so refuse on any
# explicit prod marker and require confirmation for Neon hosts.
case "$TARGET_HOST" in
  *prod*|*production*)
    if [ "$FORCE_PROD" -ne 1 ]; then
      echo "Refusing: target host '$TARGET_HOST' looks like production." >&2
      echo "For the drill, use a scratch Neon branch. For a real prod" >&2
      echo "restore, re-run with --force-prod and confirm the host." >&2
      exit 1
    fi
    ;;
esac

echo "About to restore $DUMP_FILE into host: $TARGET_HOST"
echo "This REPLACES data in the target database (--clean)."
printf 'Type the target host to confirm: '
read -r CONFIRM
if [ "$CONFIRM" != "$TARGET_HOST" ]; then
  echo "Confirmation did not match — aborting, nothing restored." >&2
  exit 1
fi

pg_restore --dbname="$RESTORE_DATABASE_URL" --clean --if-exists \
  --no-owner --no-privileges "$DUMP_FILE"

echo "Restore complete into $TARGET_HOST."
echo "Verify: row counts + app sign-in against the scratch database"
echo "(docs/operations.md, restore drill checklist)."
