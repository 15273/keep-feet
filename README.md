# AVIVFIT

Hebrew RTL gym client app + coach panel (phase 1 foundation).

The interactive prototype in `docs/prototype.html` is the **binding** visual/behavioural spec. This monorepo turns it into an installable PWA backed by a Node/TypeScript API, PostgreSQL (RLS), MinIO, Mailpit, and a pg-boss worker.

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

There is **no open self-signup**. Coaches create clients via `POST /coach/clients` (invite link/code).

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
apps/worker    pg-boss background worker (notify ack, OTP/invite cleanup)
apps/web       Vite PWA (prototype UI + API hydration)
packages/shared  Shared types / health-declaration text
apps/api/migrations  Versioned SQL (schema + RLS)
docs/          Prototype + condensed product spec
```

## Architecture decisions (phase 1)

- **pg-boss** (Postgres job queue) instead of Redis/BullMQ — keeps Compose aligned with the requested services (api, worker, postgres, S3, mail) without an extra broker.
- **Mailpit** as the local mail catcher for invite + OTP emails.
- **adobe/s3mock** as the local S3-compatible store (MinIO Hub images were not pullable here; any S3 API works in staging/prod). Body photos use a private bucket with short-lived signed URLs.
- **RLS** via `SET LOCAL app.user_id` / `app.role` on role `avivfit_app` (FORCE RLS on tenant tables).
- PWA reuses the prototype look/behaviour; phase-1 flows hydrate from the API, later-phase screens still render with demo data.

## Tests / CI

```bash
npm test   # RLS isolation + auth OTP flow (needs migrated+seeded DB)
```

GitHub Actions: install → migrate → seed → test → build.

## Phase 1 status

**Works:** auth OTP + invite onboarding, schema/RLS/seed, client home/workouts/nutrition/progress/measurements/photos APIs, coach client list/card/notifications APIs, PWA wired for those flows, Compose stack, CI.

**Stubbed / demo-only in UI:** class booking & memberships shop, weekly summary send, library import, admin branding/settings, real payments, WhatsApp/push.

**Suggested next phases:** booking+memberships (C5–C9, C29–C31), weekly summary jobs (M16–M20), coach edit program/menu (M4/M8/M11), RepDB import (M7), admin export (M28).
