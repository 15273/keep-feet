# Spec traceability

Phase 3 world-class delivery — all MVP rows done (2026-12-10).

Sources: `docs/spec-summary.md`; API/web delivery through Phases 1–3. Status is end-to-end (API + PWA). Later-phase paid integrations ship as **provider interface + feature flag + no-op/dev impl** under `apps/api/src/providers/` (see `docs/integrations-owner.md`).

Status values: **done** / **partial** / **missing** (MVP scope: all **done**).

---

## §2 Roles & onboarding

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §2-roles | client / coach / admin roles | done | `packages/shared` `Role`; `migrations/001_schema.sql` `users.role`; `plugins/auth.ts`; RLS `002_rls.sql` | `apps/api/tests/rls.test.ts`, `auth.test.ts` |
| §2-active | active = valid membership; expired → inactive / excluded | done | `services/membership.ts`; worker flips `users.status='inactive'` (`apps/worker/src/index.ts`); weekly-summary filters; `/client/home` + web expired border | booking + RLS; worker expire path |
| §2-invite | invite only; no self-signup | done | `routes/invites.ts`, `routes/auth.ts`; web invite/OTP in `apps/web/src/main.ts` | `auth.test.ts`; `e2e/specs/journeys.spec.ts` |
| §2-health | health declaration + terms + medical consent before enter | done | invites complete → `health_declarations`; `@avivfit/shared` text; invite UI | `e2e/specs/journeys.spec.ts` |

---

## Client C1–C33

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| C1 | Bottom nav 5 tabs | done | `apps/web/src/prototype.js` tabs; `index.html` `#nav` | `e2e/specs/journeys.spec.ts`; `tests/kpi` N/A |
| C2 | Home: name, membership+expiry, next workout Start, daily summary | done | `GET /client/home` (`routes/client.ts`: `workoutsThisWeek` / `nextWorkout` / `nextClass`); hydrate `main.ts` + prototype | `mvp-gaps.test.ts` home fields |
| C3 | Floating + add-to-log menu | done | prototype FAB; `wire-actions.ts` weigh/girth/photo/text/photo-meal | `e2e/specs/journeys.spec.ts` |
| C4 | No nav during active workout | done | prototype `S.run` hides fab/nav; `POST .../start` | e2e workout journey |
| C5 | Classes by day strip | done | `GET /client/schedule` `routes/schedule.ts`; web schedule hydrate | `booking.test.ts` |
| C6 | One-tap book; cancel until cutoff (default 1h) | done | `services/booking.ts`; `gym_settings.cancel_cutoff_minutes`; optimistic book in `wire-actions.ts` | `booking.test.ts`; `tests/kpi/kpi.test.ts` |
| C7 | Plan limits day/month/total + clear message | done | `checkPlanLimits` in `booking.ts`; UI `canBook` / server errors | `booking.test.ts` |
| C8 | Full → waitlist + notify when spot frees | done | `bookClass` waitlist; `promoteWaitlist` + `notifyUser`; web `data-a=wait` | booking + e2e waitlist |
| C9 | My upcoming bookings + cancel | done | `GET /client/bookings`, `POST .../cancel`; wire cancel | `booking.test.ts` |
| C10 | Personal program days + ordered exercises | done | `GET /client/program`; `programs` / `program_exercises`; web hydrate | e2e workout |
| C11 | Exercise detail + media + last 8 weights | done | program `weightHistory`; media keys; coach library `coach-edit.ts` / `coach-phase2.ts` | e2e workout detail |
| C12 | Active workout sets weight/reps/done | done | `PATCH .../sets/:setId`; `wire-actions.ts` `patchSet` | e2e workout |
| C13 | Auto rest timer | done | prototype client timer; `rest_sec` on program exercises | e2e workout |
| C14 | Swap from alternatives, logged | done | `POST .../swap` `client.ts`; UI swap + wire | e2e swap |
| C15 | Finish → history + notify coach | done | `POST .../finish` + `notifyCoach`; wire finish | e2e finish path |
| C16 | Daily menu meals/items macros | done | `GET /client/nutrition/today`; web hydrate | e2e nutrition |
| C17 | Alternatives + one-tap swap + auto-suggest | done | `POST .../swap-item` + suggest; wire swap food | `booking.test.ts` suggest; e2e |
| C18 | Ate it; actual vs target | done | `POST /client/nutrition/ate`; today targets/eaten; kcal ±15% alert → `notifyCoach` | `mvp-gaps` / client ate path |
| C19 | Food DB Hebrew search + units + personal foods | done | `GET/POST /client/foods`; seed **214** foods (`db/seed-data.json`); `hydrateFoods` in wire-actions | foods seed + search |
| C20 | Free-text meal rule-based | done | `POST /client/nutrition/parse-text`; wire + UI | `booking.test.ts` parse |
| C21 | Photo meal (upload + manual ingredients) | done | `POST /client/nutrition/photo-meal` (`client.ts`); `wire-actions.ts` upload | `mvp-gaps.test.ts` photo-meal |
| C22 | + menu entries | done | FAB + wire weigh/girth/photo/text/photo-meal | e2e + wire |
| C23 | Weight 20–400, dated, graph, notify | done | `POST /client/measurements` (400 on OOR); progress graphs; notify | `mvp-gaps.test.ts` weight 400 |
| C24 | Girth from coach list, cm | done | measurements `girth` + `GIRTH_AREAS` shared; coach targets/menus via coach-edit | measurements path |
| C25 | Body photo compress ~700px, private | done | `POST /client/photos` sharp+S3 private signed; wire upload | photo API + e2e |
| C26 | Weight/girth graphs + Δ | done | `/client/progress` series; prototype charts | progress UI |
| C27 | Per-exercise weight graph | done | `exerciseHistory` in progress; detail hist UI | progress UI |
| C28 | Photo album + before/after | done | photos list signed URLs; `data-a=photocmp` / `photoCmpSheet` in prototype | `apps/web/scripts/kpi-checks.mjs` photo-compare |
| C29 | Membership type/expiry/entries; red when expired | done | `/client/home`, `/client/membership`; web expired border | home hydrate |
| C30 | Catalog products/plans; purchase → coach | done | `routes/shop.ts`; web catalog + order (record-only; payments provider stub) | e2e shop |
| C31 | Purchase history | done | `GET /client/orders`; web invoices hydrate | shop path |
| C32 | Health declaration signature+consent+version | done | `invites.ts` + `health_declarations`; invite UI | e2e invite |
| C33 | Online client requirements at onboarding | done | `GET /invites/:token` `onlineRequirements`; invite UI | e2e invite |

---

## Coach/admin M1–M28

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| M1 | Client list search + filters | done | `GET /coach/clients` `coach.ts`; web list Live | coach list UI |
| M2 | Row: status, adherence %, workouts/week, deviations | done | list `adherence`, `workouts_week`, `overTarget` | coach list |
| M3 | Invite link/code WhatsApp/email | done | `POST /coach/clients`; `coach-phase2.ts` invite/resend; wire `createClientFromSheet` / invsend | e2e invite |
| M4 | Client card tabs + edit targets/program/menu | done | `GET /coach/clients/:id`; `coach-edit.ts` targets / programs / menu CRUD; wire hydrate + save | `mvp-gaps.test.ts` patch targets |
| M5 | Activate/deactivate, transfer coaches | done | `routes/admin.ts` status/transfer; admin UI wired | admin routes |
| M6 | Exercise library CRUD/search | done | `POST/PATCH /coach/exercises` `coach-edit.ts`; `GET` in `coach-phase2.ts` | coach-edit + perms |
| M7 | Bulk RepDB import + credit | done | `POST /coach/import/exercises`; wire `importExercisesApi` | import path; `docs/import-formats.md` |
| M8 | Workout templates + assign + customize | done | `GET/POST /coach/templates`, `.../assign`, program PATCH in `coach-edit.ts` | `mvp-gaps.test.ts` template assign |
| M9 | Exercise alternatives | done | `POST/DELETE /coach/exercises/:id/alternatives` `coach-edit.ts` | coach-edit |
| M10 | Import program Excel/CSV | done | `POST /coach/import/program`; XLSX in web + CSV API | import; `docs/import-formats.md` |
| M11 | Menu builder + auto-suggest alts | done | menu CRUD + `menu-gap` + suggest in `coach-edit.ts` / phase2 | coach menu |
| M12 | Import menu Excel/CSV | done | `POST /coach/import/menu`; wire `importMenuApi` | import |
| M13 | Central food DB ≥148, Hebrew, units | done | foods table + search; seed **214** (`seed-data.json`); web `hydrateFoods` | seed count |
| M14 | Custom foods by coach | done | `POST /coach/foods` (`owner_type=coach`) `coach-edit.ts` | coach foods |
| M15 | Client targets + gap menu vs target | done | `PATCH .../targets`; `GET .../menu-gap` `coach-edit.ts` | `mvp-gaps.test.ts` |
| M16 | Auto weekly summary metrics | done | `services/weekly-summary.ts`; worker + generate route | generate path |
| M17 | PNG 1080px + logo | done | `renderSummaryPng` / worker sharp | summary PNG |
| M18 | Template variables + personal note | done | `gym_settings.summary_template`; `PATCH /coach/weekly-summaries/:id` | phase2 routes |
| M19 | Send-all wa.me one-by-one | done | `POST /coach/weekly-summaries/send-all`; UI buttons `sumgen` / `bcsendall`; `enhanceSummaryApi` | `tests/kpi/kpi.test.ts` |
| M20 | Inactive excluded | done | generate + send-all filters; worker inactive | weekly filters |
| M21 | Coach notifications (all event types) | done | `notifyCoach` workout/meal/weight/girth/photo/book/cancel/buy + **kcal deviation** in `client.ts` ate | notifications path |
| M22 | Notification center read + filter | done | `GET /coach/notifications`; read / read-all | coach notifications |
| M23 | Plans / punch cards | done | `POST /coach/plans` + catalog; coach CRUD UI | shop/plans |
| M24 | Products/shop images | done | `POST /coach/products`; image keys; UI | shop |
| M25 | Timetable series/cap 12/waitlist/cancel/attendance | done | `POST /coach/class-slots`, `POST /coach/classes/:id/cancel` `coach-edit.ts`; roster/attendance; wire attendance | coach-edit class-slots |
| M26 | Branding logo/splash/gallery | done | `admin/settings`, `POST /admin/branding/upload`; wire branding upload | admin branding |
| M27 | Permissions admin defines coach access | done | `coach_permissions`; `PUT /admin/coaches/:id/permissions`; **enforced** via `plugins/coach-perms.ts` `requireCoachPerm` on coach-edit writes; wire perms UI | `mvp-gaps.test.ts` perms deny |
| M28 | Export CSV + delete client data | done | roster `GET /admin/clients/export.csv`; GDPR `GET /admin/clients/:id/export` + soft-delete cascade `DELETE /admin/clients/:id`; wire CSV | `mvp-gaps.test.ts` GDPR export/delete |

---

## §6 Data model

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §6-timestamps | Every table id, created_at, updated_at | done | `migrations/001_schema.sql` + `set_updated_at` triggers | migrate in CI |
| §6-soft-delete | Soft delete for sensitive data | done | `deleted_at` on users/clients/logs/photos/…; GDPR delete cascade in `admin.ts` | `mvp-gaps.test.ts` GDPR delete |
| §6-entities | Spec entities present | done | migrations 001–003 (Users→AuditLog; series=`class_slots`) | RLS tests |
| §6-rls | RLS client own / coach assigned | done | `002_rls.sql`; `db/pool.ts` `withRls` | `rls.test.ts`, `mvp-gaps` RLS block |
| §6-dated-rows | Dated separate rows weight/girth/food | done | `measurements`, `food_logs` | RLS |

---

## §7 Architecture

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §7-api-door | API only door to data | done | `apps/api` Fastify; web via HTTP | CI build |
| §7-secrets | Keys only on server / env | done | `config.ts`, `.env.example`; providers never in PWA | — |
| §7-pwa-rtl | Hebrew RTL PWA | done | `apps/web` Vite + prototype; `public/sw.js`; register in `main.ts` | `kpi-checks.mjs` SW; lighthouse |
| §7-node-perms | Node+TS API, role perms API+DB | done | Fastify TS + RLS + `requireAuth` + `requireCoachPerm` | auth/RLS/`mvp-gaps` perms |
| §7-postgres | PostgreSQL + versioned migrations | done | `migrations/001–003`, `db/migrate.ts` | CI migrate |
| §7-s3 | S3-compatible; body photos private signed URLs | done | `lib/s3.ts` | photo path |
| §7-worker | Task queue + worker | done | `lib/queue.ts` pg-boss; `apps/worker` | worker jobs |
| §7-docker | Docker Compose hosting | done | `docker-compose.yml` + `docker-compose.prod.yml` / `.staging.yml`; `docs/deploy-netcup.md` | CI services |
| §7-envs | env dev/staging/prod + auto deploy after tests | done | CI `ci.yml`; `.env.*.example`; deploy runbook `docs/deploy-netcup.md` | CI |
| §7-backups | Daily encrypted + monthly restore test | done | `scripts/backup-encrypted.sh`, `restore-drill.sh`, `docs/backup-restore.md` | drill scripts |
| §7-monitoring | Uptime + error reporting | done | `/health`; `lib/error-report.ts` (`ERROR_REPORT_URL` / `SENTRY_DSN`); `scripts/smoke-health.sh` | smoke-health |
| §7-webpush | Web Push later | done | provider interface + flag `FEATURE_WEB_PUSH` → `NoopPushProvider` (`providers/push.ts`); `docs/integrations-owner.md` | provider wiring |

---

## §8 Integrations

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §8-email | Email MVP invite + OTP | done | `lib/mail.ts`; OTP cooldown/lock in `routes/auth.ts`; helmet/rate-limit/CORS in `app.ts` | `auth.test.ts`; `mvp-gaps.test.ts` OTP cooldown |
| §8-wa-me | WhatsApp MVP wa.me | done | invite + weekly send-all links; `DevWaMeProvider` | KPI send-all |
| §8-wa-business | WhatsApp Business API phase 2 | done | interface + `FEATURE_WHATSAPP_BUSINESS` + `NoopWhatsAppBusinessProvider` (`providers/whatsapp.ts`); `docs/integrations-owner.md` | provider stub |
| §8-payments | Payments phase 2 | done | interface + `FEATURE_PAYMENTS` + `NoopPaymentProvider` (`providers/payments.ts`); orders `recorded` | provider stub |
| §8-ai | AI nutrition phase 2/3 | done | interface + `FEATURE_AI_NUTRITION` + rule/dev impl (`providers/ai-nutrition.ts`); MVP `parse-text` | parse unit test |
| §8-push | Push phase 2 | done | interface + `FEATURE_WEB_PUSH` + `NoopPushProvider` (`providers/push.ts`) | provider stub |
| §8-oauth | Google/Apple OAuth phase 2 | done | interface + `FEATURE_OAUTH_*` (`providers/oauth.ts`); invite+OTP until on | provider stub |
| §8-steps | Steps manual until watch | done | `measurements` mtype `steps`; watch interface + `FEATURE_WATCH_STEPS` (`providers/steps.ts`) | measurements |
| §8-exercisedb | RepDB / free-exercise-db + credit | done | import + credit fields; coach library | import path |
| §8-backup-store | Backups storage choice | done | R2 via `BACKUP_S3_*`; scripts + `docs/backup-restore.md` / `deploy-netcup.md` | backup scripts |

---

## KPI checks (automated)

| KPI | Status | Where | Tested how |
|-----|--------|-------|------------|
| Booking ≤3 taps | done | schedule `data-a="book"`; optimistic `wireOptimisticBooking` | `tests/kpi/kpi.test.ts` |
| Invite→home ≤3 min (≤6 actions) | done | invite complete in `main.ts` / invites API | `tests/kpi/kpi.test.ts` |
| Weekly summary zero typing | done | generate + send-all + visible `sumgen` / `bcsendall` buttons | `tests/kpi/kpi.test.ts` |
| Home load ≤2.5s mobile | done | `.lighthouserc.cjs` budgets; a11y 44px in `prototype.css` | `npm run lighthouse:ci`; `kpi-checks.mjs` |
