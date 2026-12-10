# AVIVFIT

Hebrew RTL gym client app + coach panel (full MVP spec delivery).

The interactive prototype in `docs/prototype.html` is the **binding** visual/behavioural spec. This monorepo turns it into an installable PWA backed by a Node/TypeScript API, PostgreSQL (RLS), S3-compatible media, Mailpit, and a pg-boss worker.

## Quick start

```bash
cp .env.example .env
# If containers cannot reach each other (rare nested-Docker hosts):
#   sudo ./scripts/fix-docker-network.sh
docker compose up --build
```

Services:

| Service | URL |
|---------|-----|
| PWA | http://localhost:5173 |
| API | http://localhost:3000/health |
| Mailpit (OTP emails) | http://localhost:8025 |
| S3 mock | http://localhost:9000 |
| Postgres | localhost:5432 |

On API boot: migrations + seed run automatically (`RUN_MIGRATE_ON_BOOT` / `RUN_SEED_ON_BOOT`).

### Seeded logins (email OTP, no passwords)

| Role | Email |
|------|-------|
| Client (נועם) | `client@avivfit.local` |
| Coach | `coach@avivfit.local` |
| Admin | `admin@avivfit.local` |

1. Open the PWA → enter email → **שלחו לי קוד**
2. Copy the 6-digit code from Mailpit (or from the API JSON `devCode` in non-production)
3. Enter the code → home / coach panel

There is **no open self-signup**. Coaches create clients via `POST /coach/clients` (invite link/code). Invite UI: coach client card → שליחת הזמנה.

## Local development (without full compose)

```bash
docker compose up -d postgres s3 mailpit
npm install
npm run build -w @avivfit/shared
npm run migrate
npm run seed
npm run dev:api      # :3000
npm run dev:worker
npm run dev:web      # :5173 (proxies /api → :3000)
```

## Monorepo layout

```
apps/api       Fastify + TypeScript API (only door to data)
apps/worker    pg-boss jobs: cleanup, weekly-summary PNG, notify ack
apps/web       Vite PWA (prototype UI + API hydration)
packages/shared  Shared types / health-declaration text
apps/api/migrations  Versioned SQL (schema + RLS + phase2)
docs/          Prototype, condensed spec, import formats + CSV samples
```

## Phase 2 features

- **Schedule / booking / memberships** — classes from recurring slots (cap ≤12), book/cancel with coach-set cutoff (default 60m), plan limits (day/week/month/total) with clear Hebrew block messages, waitlist + in-app notify on promote, attendance, membership expiry → inactive/red + excluded from broadcasts
- **Weekly summary** — worker + API generate per active client (kcal, steps, workouts, weights, girths); PNG 1080px; editable template + note; send-all returns ordered `wa.me` links; `WeeklySummary` rows stored
- **Shop** — plans + products catalog, order recorded (no payment), coach notification, purchase history; buying a plan renews membership
- **Imports** — RepDB/free-exercise-db JSON + images (start/peak, RepDB credit); program/menu CSV (see `docs/import-formats.md`); auto food alternatives; free-text meal parse
- **Admin** — invite resend/link, activate/deactivate + transfer coaches, branding upload, coach permissions, client CSV export + soft-delete, `AuditLog` on sensitive actions

## Architecture decisions

- **pg-boss** (Postgres job queue) instead of Redis/BullMQ
- **adobe/s3mock** for local S3 (any S3 API in staging/prod)
- Classes are **materialised on demand** from `class_slots` for a date window (not every occurrence pre-seeded forever)
- Cancel cutoff lives in `gym_settings` + per-slot/class override (default **60 minutes**)
- Waitlist promotion runs **synchronously on cancel** (API) and notifies the client in-app
- Weekly PNG rendered with **sharp** (SVG → PNG); send-all opens `wa.me` one-by-one in the PWA (no WhatsApp Business API in MVP)
- Shop records orders only — **no payment processor**
- Secrets only via env (see `.env.example`)

## Tests / CI

```bash
npm test          # RLS + auth OTP + booking limits + food parse
npm run test:kpi  # Booking taps / invite steps / weekly-summary route grep
npm run test:e2e  # Playwright journeys (needs api+web+mailpit; skips if down)
npm run lighthouse:ci  # Mobile perf budgets vs apps/web/dist (skips if Chrome missing)
```

GitHub Actions: install → migrate → seed → unit test → KPI → build; separate `e2e` job with Postgres + Mailpit; Lighthouse step when possible.

## iOS (TestFlight)

Capacitor 9 wraps `apps/web` (`ios/`, bundle `com.avivfit.app`). Build-time API URL: `VITE_API_URL`. Allow `capacitor://localhost` in API `WEB_ORIGIN`. Full archive/upload steps: [docs/ios-testflight.md](docs/ios-testflight.md).

```bash
export VITE_API_URL="https://app.YOUR_DOMAIN/api"
npm run ios:sync
npm run ios:open
```

## Ops & deploy docs

| Doc | Topic |
|-----|--------|
| [docs/ios-testflight.md](docs/ios-testflight.md) | Capacitor iOS → Xcode archive / TestFlight |
| [docs/deploy-netcup.md](docs/deploy-netcup.md) | Netcup VPS, Docker, Cloudflare DNS/WAF, R2, compose up, smoke |
| [docs/backup-restore.md](docs/backup-restore.md) | Encrypted daily backups + monthly restore drill |
| [docs/integrations-owner.md](docs/integrations-owner.md) | Keys / Meta / payments / AI / push — owner checklist |
| [docs/spec-traceability.md](docs/spec-traceability.md) | C1–C33 / M1–M28 / §2·6·7·8 status matrix |

**Compose:** `docker-compose.yml` (dev) · `docker-compose.staging.yml` · `docker-compose.prod.yml` (Caddy TLS, no Mailpit, migrate on boot, no seed). Env templates: `.env.staging.example`, `.env.production.example`.

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
./scripts/smoke-health.sh https://app.YOUR_DOMAIN/api
```

## Status

**MVP (C1–C33 / M1–M28):** delivered end-to-end — see [docs/spec-traceability.md](docs/spec-traceability.md). Includes coach edit APIs, GDPR export/delete, security hardening, PWA offline shell, Playwright journeys, KPI checks, prod Compose + Netcup/Cloudflare docs. Exercise media licensing: [docs/media-licenses.md](docs/media-licenses.md).

**Later phases (provider stubs + feature flags only):** WhatsApp Business API, Israeli payments, AI nutrition, Web Push, Google/Apple login, watch steps — see [docs/integrations-owner.md](docs/integrations-owner.md).
