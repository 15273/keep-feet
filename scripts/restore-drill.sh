#!/usr/bin/env bash
# Monthly restore drill: decrypt an encrypted dump into a temporary database.
# Exit nonzero on any failure.
#
# Usage:
#   ./scripts/restore-drill.sh [path/to/backup.sql.gz.enc]
# Env:
#   BACKUP_ENCRYPTION_KEY (required)
#   POSTGRES_* for admin connection (defaults: localhost/avivfit)
#   RESTORE_DB_NAME (default: avivfit_restore_drill)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY must be set}"
: "${POSTGRES_USER:=avivfit}"
: "${POSTGRES_HOST:=127.0.0.1}"
: "${POSTGRES_PORT:=5432}"
: "${POSTGRES_DB:=avivfit}"
RESTORE_DB="${RESTORE_DB_NAME:-avivfit_restore_drill}"

export PGPASSWORD="${POSTGRES_PASSWORD:-${PGPASSWORD:-}}"
if [[ -z "${PGPASSWORD}" ]]; then
  echo "[restore-drill] POSTGRES_PASSWORD or PGPASSWORD required" >&2
  exit 1
fi

ENC_FILE="${1:-}"
if [[ -z "$ENC_FILE" ]]; then
  ENC_FILE="$(ls -1t "$ROOT"/backups/avivfit-*.sql.gz.enc 2>/dev/null | head -1 || true)"
fi
if [[ -z "$ENC_FILE" || ! -f "$ENC_FILE" ]]; then
  echo "[restore-drill] no encrypted backup found; pass a path or run backup-encrypted.sh first" >&2
  exit 1
fi

echo "[restore-drill] using $ENC_FILE"
TMP_SQL="$(mktemp /tmp/avivfit-restore-XXXXXX.sql)"
cleanup() {
  rm -f "$TMP_SQL"
}
trap cleanup EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -pass "env:BACKUP_ENCRYPTION_KEY" -in "$ENC_FILE" \
  | gunzip -c > "$TMP_SQL"

BYTES="$(wc -c < "$TMP_SQL" | tr -d ' ')"
if [[ "$BYTES" -lt 100 ]]; then
  echo "[restore-drill] decrypted dump too small" >&2
  exit 1
fi

PSQL=(psql -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -U "$POSTGRES_USER" -v ON_ERROR_STOP=1)

echo "[restore-drill] recreating database ${RESTORE_DB}"
"${PSQL[@]}" -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${RESTORE_DB}' AND pid <> pg_backend_pid();" || true
"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS ${RESTORE_DB};"
"${PSQL[@]}" -d postgres -c "CREATE DATABASE ${RESTORE_DB};"

echo "[restore-drill] restoring dump"
"${PSQL[@]}" -d "$RESTORE_DB" -f "$TMP_SQL" >/tmp/avivfit-restore-drill.log

# Sanity checks — tables that must exist after a real backup
TABLE_COUNT="$("${PSQL[@]}" -d "$RESTORE_DB" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';")"
USER_COUNT="$("${PSQL[@]}" -d "$RESTORE_DB" -Atc "SELECT count(*) FROM users;" 2>/dev/null || echo 0)"

echo "[restore-drill] public tables=${TABLE_COUNT} users=${USER_COUNT}"
if [[ "${TABLE_COUNT}" -lt 5 ]]; then
  echo "[restore-drill] FAIL: expected schema tables" >&2
  exit 1
fi

echo "[restore-drill] PASS — drop temp DB with: DROP DATABASE ${RESTORE_DB};"
# Leave restore DB for inspection; operators may drop manually.
# Uncomment to auto-drop:
# "${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS ${RESTORE_DB};"

exit 0
