#!/usr/bin/env bash
# Daily encrypted Postgres backup for AVIVFIT.
# Usage: ./scripts/backup-encrypted.sh
# Requires: pg_dump, gzip, openssl; optional aws CLI for S3/R2 upload.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY must be set}"
: "${POSTGRES_USER:=avivfit}"
: "${POSTGRES_DB:=avivfit}"
: "${POSTGRES_HOST:=127.0.0.1}"
: "${POSTGRES_PORT:=5432}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="${BACKUP_DIR:-$ROOT/backups}"
mkdir -p "$OUT_DIR"
BASENAME="avivfit-${POSTGRES_DB}-${STAMP}.sql.gz.enc"
OUT_FILE="${OUT_DIR}/${BASENAME}"

echo "[backup] dumping ${POSTGRES_USER}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}"

export PGPASSWORD="${POSTGRES_PASSWORD:-${PGPASSWORD:-}}"
if [[ -z "${PGPASSWORD}" ]]; then
  echo "[backup] POSTGRES_PASSWORD or PGPASSWORD required" >&2
  exit 1
fi

pg_dump \
  -h "$POSTGRES_HOST" \
  -p "$POSTGRES_PORT" \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  --no-owner \
  --format=plain \
  | gzip -9 \
  | openssl enc -aes-256-cbc -salt -pbkdf2 -pass "env:BACKUP_ENCRYPTION_KEY" \
  > "$OUT_FILE"

SIZE="$(wc -c < "$OUT_FILE" | tr -d ' ')"
if [[ "$SIZE" -lt 64 ]]; then
  echo "[backup] output too small (${SIZE} bytes) — abort" >&2
  rm -f "$OUT_FILE"
  exit 1
fi

echo "[backup] wrote ${OUT_FILE} (${SIZE} bytes)"

if [[ -n "${BACKUP_S3_BUCKET:-}" ]]; then
  : "${BACKUP_S3_ACCESS_KEY:?BACKUP_S3_ACCESS_KEY required when BACKUP_S3_BUCKET set}"
  : "${BACKUP_S3_SECRET_KEY:?BACKUP_S3_SECRET_KEY required when BACKUP_S3_BUCKET set}"
  export AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY"
  export AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY"
  export AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}"
  ENDPOINT_ARGS=()
  if [[ -n "${BACKUP_S3_ENDPOINT:-}" ]]; then
    ENDPOINT_ARGS+=(--endpoint-url "$BACKUP_S3_ENDPOINT")
  fi
  KEY="postgres/${BASENAME}"
  echo "[backup] uploading s3://${BACKUP_S3_BUCKET}/${KEY}"
  aws s3 cp "$OUT_FILE" "s3://${BACKUP_S3_BUCKET}/${KEY}" "${ENDPOINT_ARGS[@]}"
  echo "[backup] uploaded"
else
  echo "[backup] BACKUP_S3_BUCKET unset — kept local only"
fi

# Retain last 14 local encrypted dumps
ls -1t "$OUT_DIR"/avivfit-*.sql.gz.enc 2>/dev/null | tail -n +15 | xargs -r rm -f

echo "[backup] done"
