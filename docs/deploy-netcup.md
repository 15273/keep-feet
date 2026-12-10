# Deploy AVIVFIT on Netcup VPS + Cloudflare

Step-by-step for staging and production. Local/dev remains `docker compose up` (Mailpit + s3mock).

## 1. Netcup VPS

1. Create a VPS (Ubuntu 22.04/24.04 LTS recommended, ≥2 vCPU / 4 GB RAM for pilot).
2. Point a DNS A/AAAA record later via Cloudflare; note the server public IP.
3. SSH as root (or sudo user): `ssh root@YOUR_IP`
4. Harden basics: create deploy user, disable password SSH, enable `ufw` allowing `22/80/443` only.

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

## 2. Install Docker

```bash
curl -fsSL https://get.docker.com | sh
usermod -aG docker "$USER"
# log out/in, then:
docker compose version
```

Clone the repo to `/opt/avivfit` (or your path):

```bash
git clone <repo-url> /opt/avivfit
cd /opt/avivfit
```

## 3. Cloudflare DNS (proxied)

1. Add zone for your domain (Aviv’s Cloudflare account).
2. Create records (orange-cloud **Proxied**):
   - `app` → VPS IP (production)
   - `staging` → VPS IP (staging; optional separate host)
   - Optional `media` CNAME to R2 public bucket / custom domain
3. SSL/TLS mode: prefer **Full** (encrypts CF→origin; Caddy uses `tls internal` by default in `deploy/Caddyfile`).
   - Use **Full (strict)** only after mounting real certs under `deploy/certs` and switching the Caddyfile `tls` lines.
   - Avoid **Flexible** long-term (HTTP to origin).
4. WAF basics: enable managed ruleset; rate-limit `/api/auth/*` if available; challenge obvious countries if abuse appears; block known bad bots.

## 4. Cloudflare R2 (media + backups)

1. Create buckets: `avivfit-media`, `avivfit-private`, `avivfit-backups` (+ `-staging` variants).
2. Create an API token with Object Read/Write on those buckets.
3. Set `S3_*` and `BACKUP_S3_*` in env files (see `.env.production.example`).
4. Private body photos use the private bucket + short-lived signed URLs (`SIGNED_URL_TTL_SECONDS`).

## 5. Env secrets

```bash
cp .env.production.example .env.production   # prod
cp .env.staging.example .env.staging         # staging
chmod 600 .env.production .env.staging
# Fill: JWT_SECRET, Postgres passwords, SMTP, R2 keys, DOMAIN, PUBLIC_* URLs, BACKUP_ENCRYPTION_KEY
```

Notes:

- `RUN_MIGRATE_ON_BOOT=true`, `RUN_SEED_ON_BOOT=false` in production compose.
- Staging may set `RUN_SEED_ON_BOOT=true` once for QA, then flip false.
- Real SMTP required (no Mailpit). Verify domain SPF/DKIM/DMARC for OTP + invite mail.
- `LOG_LEVEL`, `SENTRY_DSN` / `ERROR_REPORT_URL` for observability (API/worker hook may land separately).

## 6. Compose up

**Production:**

```bash
cd /opt/avivfit
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml ps
./scripts/smoke-health.sh https://app.YOUR_DOMAIN/api
# or: ./scripts/smoke-health.sh http://127.0.0.1:8080  # caddy internal :8080
```

**Staging** (separate volumes/ports; see `docker-compose.staging.yml`):

```bash
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
./scripts/smoke-health.sh https://staging.YOUR_DOMAIN/api
```

Proxy routing (`deploy/Caddyfile`): `/api/*` → `api:3000` (prefix stripped), `/` → `web:80`, `/health` → API.

Postgres is bound to `127.0.0.1` only (prod `:5432`, staging `:5433`) for host backups — not public.

## 7. Smoke test

1. `GET /health` → `{"ok":true,...}`
2. Open PWA URL → request OTP for a seeded/staging user (or complete invite flow)
3. Book a class; open coach panel; generate weekly summary if seeded
4. Confirm Mail is received via real SMTP (staging inbox)
5. Upload a body photo; confirm private object in R2 (not public bucket)

## 8. Staging vs prod

| | Staging | Production |
|--|---------|------------|
| Compose file | `docker-compose.staging.yml` | `docker-compose.prod.yml` |
| Env file | `.env.staging` | `.env.production` |
| Domain | `staging.…` | `app.…` |
| DB volume | `postgres_data_staging` | `postgres_data_prod` |
| Seed on boot | optional | **false** |
| Backups | optional local | daily encrypted → R2 |

Promote by merging tested commits to the deploy branch and re-running prod compose build on the VPS (or CI CD later). Never point staging DB credentials at prod.

## 9. Backups & monitoring

- Cron + drill: [backup-restore.md](./backup-restore.md)
- Uptime: Cloudflare / external ping on `/health`
- Errors: set `SENTRY_DSN` or `ERROR_REPORT_URL` when the API hook is enabled

## 10. Integrations owner inputs

See [integrations-owner.md](./integrations-owner.md) for WhatsApp Business, payments, AI, push, OAuth, watch — what Aviv must provide before those flags turn on.
