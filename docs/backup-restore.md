# Backups & restore drills

Encrypted Postgres dumps: `pg_dump | gzip | openssl enc -aes-256-cbc` (PBKDF2). Upload to Cloudflare R2 / S3 when `BACKUP_S3_*` is set; otherwise files land in `./backups/`.

## Scripts

| Script | Purpose |
|--------|---------|
| `scripts/backup-encrypted.sh` | Create encrypted dump; optional S3/R2 upload |
| `scripts/restore-drill.sh` | Decrypt into temp DB `avivfit_restore_drill`; exit nonzero on failure |

Required env (see `.env.production.example`):

- `BACKUP_ENCRYPTION_KEY` — openssl passphrase
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_HOST` (default `127.0.0.1`), `POSTGRES_PORT` (prod compose binds `127.0.0.1:5432`)
- Optional: `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY`, `BACKUP_S3_REGION`

## Daily cron (on the VPS)

```cron
# /etc/cron.d/avivfit-backup — 03:15 UTC daily
15 3 * * * root set -a; . /opt/avivfit/.env.production; set +a; cd /opt/avivfit && ./scripts/backup-encrypted.sh >> /var/log/avivfit-backup.log 2>&1
```

Install `postgresql-client`, `openssl`, and `awscli` (v2) on the host. For R2, set `BACKUP_S3_ENDPOINT` to the account R2 S3 API URL.

## Monthly restore drill checklist

1. Confirm the latest encrypted object exists in R2/S3 **or** under `./backups/`.
2. If remote only: `aws s3 cp s3://$BACKUP_S3_BUCKET/postgres/<file> ./backups/ --endpoint-url $BACKUP_S3_ENDPOINT`
3. Run: `BACKUP_ENCRYPTION_KEY=… POSTGRES_PASSWORD=… ./scripts/restore-drill.sh ./backups/<file>`
4. Verify script exits **0**; note `public tables` / `users` counts in the log.
5. Spot-check: `psql … -d avivfit_restore_drill -c 'SELECT email, role FROM users LIMIT 5;'`
6. Drop drill DB: `DROP DATABASE avivfit_restore_drill;`
7. Record date + operator + dump filename in the ops runbook / Slack.

Failure (nonzero exit, empty decrypt, missing tables) → treat as a **P1** until a fresh backup succeeds and a drill passes.
