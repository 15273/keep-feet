# AVIVFIT

Hebrew RTL gym client app + coach panel (Phase 2 MVP pilot).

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
npm test   # RLS + auth OTP + booking limits + food parse
```

GitHub Actions: install → migrate → seed → test → build.

## Pilot deploy checklist (Netcup VPS + Cloudflare)

Not automated in this repo (per scope). Needed before production pilot:

1. VPS with Docker Compose; point Cloudflare DNS + WAF at the host
2. Real `JWT_SECRET`, Postgres passwords, SMTP provider with verified domain (replace Mailpit)
3. S3-compatible bucket (Cloudflare R2 or similar) for media + private body photos
4. Set `PUBLIC_WEB_URL` / `PUBLIC_API_URL` / `NODE_ENV=production`
5. TLS termination (Cloudflare or Caddy/nginx)
6. Daily off-host encrypted DB backups + restore drill
7. Optional: WhatsApp Business API later (MVP uses `wa.me`)

## Status

**Works (pilot MVP):** everything in Phase 1 plus schedule/booking/memberships, shop orders, weekly summaries, imports, admin tooling, RLS coverage for new tables.

**Still stubbed / later:** real payments & invoices, WhatsApp Business API, push, AI nutrition/photo, Google/Apple login, watch/Health steps, licensed exercise animations.
