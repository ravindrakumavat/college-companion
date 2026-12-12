#!/usr/bin/env bash
# College Companion database backup (Phase 4, D4).
#
# Usage:
#   DATABASE_URL=postgresql://... scripts/backup-db.sh [output-dir]
#
# Writes a timestamped pg_dump custom-format file (default ./backups,
# gitignored) and prints ONLY the file path + size — never the
# connection string or credentials. Restore with scripts/restore-db.sh.
# Runbook + scheduled GitHub Actions version: docs/operations.md.
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set — refusing to guess a database." >&2
  exit 1
fi
command -v pg_dump >/dev/null || {
  echo "pg_dump not found. Install PostgreSQL client tools (version >= server)." >&2
  exit 1
}

OUT_DIR="${1:-./backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="$OUT_DIR/college-companion-$STAMP.dump"

# --no-owner/--no-privileges: the dump must restore cleanly into a
# scratch Neon branch whose role names differ from production.
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$OUT_FILE"

echo "Backup written: $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
echo "Verify it lists cleanly:  pg_restore --list \"$OUT_FILE\" | head"
