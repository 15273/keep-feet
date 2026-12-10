# Spec traceability (initial)

Living document; Phase 3 PR closes remaining partial/missing to done.

Sources: product spec `docs/spec-summary.md`; API audit `/tmp/avivfit-api-audit.md` (2026-12-10); web audit `/tmp/avivfit-web-audit.md` (2026-12-10). Status reflects **end-to-end product** (API + binding PWA), not API alone.

Status values: **done** / **partial** / **missing**.

---

## §2 Roles & onboarding

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §2-roles | client / coach / admin roles | done | `packages/shared` `Role`; `apps/api/migrations/001_schema.sql` `users.role`; `apps/api/src/plugins/auth.ts` `requireAuth`; RLS `002_rls.sql` | `apps/api/tests/rls.test.ts`, `apps/api/tests/auth.test.ts` |
| §2-active | active = valid membership; expired → inactive / excluded | partial | `apps/api/src/services/membership.ts`; weekly-summary filters; `/client/home` `expired`; web red border in `apps/web/src/main.ts` / prototype | booking + RLS tests; no auto `users.status=inactive` flip |
| §2-invite | invite only; no self-signup | done | `apps/api/src/routes/invites.ts`, `apps/api/src/routes/auth.ts`; `apps/web/src/main.ts` invite/OTP | `apps/api/tests/auth.test.ts` |
| §2-health | health declaration + terms + medical consent before enter | done | `invites.ts` complete → `health_declarations`; `HEALTH_DECLARATION_TEXT` in `@avivfit/shared`; web invite UI | auth path indirect; e2e planned `e2e/journeys.spec.ts` |

---

## Client C1–C33

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| C1 | Bottom nav 5 tabs | done | `apps/web/src/prototype.js` tabs; `apps/web/index.html` `#nav` | visual / prototype; KPI static N/A |
| C2 | Home: name, membership+expiry, next workout Start, daily summary | partial | `GET /client/home` `apps/api/src/routes/client.ts`; hydrate in `apps/web/src/main.ts` / prototype home | none dedicated; stepsYesterday/todayNutrition underused in UI |
| C3 | Floating + add-to-log menu | partial | prototype FAB; API under `/client/*` | none; photo-meal/text still mostly local |
| C4 | No nav during active workout | done | prototype `S.run` hides fab/nav; `POST .../start` | none (UI) |
| C5 | Classes by day strip | done | `GET /client/schedule` `apps/api/src/routes/schedule.ts`; web schedule hydrate | `apps/api/tests/booking.test.ts` |
| C6 | One-tap book; cancel until cutoff (default 1h) | done | `apps/api/src/services/booking.ts`; `gym_settings.cancel_cutoff_minutes`; web `data-a=book/cancel` | `booking.test.ts`; KPI `tests/kpi/kpi.test.ts` |
| C7 | Plan limits day/month/total + clear message | done | `checkPlanLimits` in `booking.ts`; UI `canBook` / server errors | `booking.test.ts` daily limit |
| C8 | Full → waitlist + notify when spot frees | done | `bookClass` waitlist; `promoteWaitlist` + `notifyUser`; web `data-a=wait` | promote/notify path untested |
| C9 | My upcoming bookings + cancel | done | `GET /client/bookings`, `POST .../cancel`; web mine state | cancel in `booking.test.ts` |
| C10 | Personal program days + ordered exercises | done | `GET /client/program`; tables `programs`/`program_exercises`; web hydrate | none |
| C11 | Exercise detail + media + last 8 weights | partial | program payload `weightHistory`; schema media keys; coach `GET /coach/exercises` | none; client missing start/peak media URLs |
| C12 | Active workout sets weight/reps/done | partial | API `PATCH .../sets/:setId`; UI local — set PATCH orphan | none |
| C13 | Auto rest timer | done | prototype client timer; `rest_sec` on program exercises | none (UI) |
| C14 | Swap from alternatives, logged | partial | `POST .../swap` `client.ts`; UI swap sheet; swap API orphan from web | none |
| C15 | Finish → history + notify coach | partial | `POST .../finish` + `notifyCoach`; finish POST from web | none |
| C16 | Daily menu meals/items macros | done | `GET /client/nutrition/today`; web hydrate | none |
| C17 | Alternatives + one-tap swap + auto-suggest | partial | API swap-item + suggest; UI demo — API orphan | unit suggest in `booking.test.ts` |
| C18 | Ate it; actual vs target | partial | `POST /client/nutrition/ate`; today `targets`/`eaten`; UI ate POST | none; no whole-meal API |
| C19 | Food DB Hebrew search + units + personal foods | partial | `GET/POST /client/foods`; seed 32 foods; UI uses embedded ≥148 list | none |
| C20 | Free-text meal rule-based | partial | `POST /client/nutrition/parse-text`; UI local parser — API orphan | `booking.test.ts` parse |
| C21 | Photo meal (upload + manual ingredients) | missing | `food_logs.source` allows `photo` only; UI local compress | none |
| C22 | + menu entries | partial | FAB + APIs for weigh/girth/photo/text; meal photo missing | none |
| C23 | Weight 20–400, dated, graph, notify | done | `POST /client/measurements`; `GET /client/progress`; FAB POST | none (range fail returns 200+error) |
| C24 | Girth from coach list, cm | partial | measurements `girth` + `GIRTH_AREAS` shared; no coach-configurable API | none |
| C25 | Body photo compress ~700px, private | partial | `POST /client/photos` sharp+S3 private; UI local DataURLs — API orphan | none |
| C26 | Weight/girth graphs + Δ | partial | `/client/progress` series; deltas in prototype UI | none |
| C27 | Per-exercise weight graph | done | `exerciseHistory` in progress; detail hist UI | none |
| C28 | Photo album + before/after | partial | photos list signed URLs; before/after UI missing | none |
| C29 | Membership type/expiry/entries; red when expired | done | `/client/home`, `/client/membership`; web expired border | none |
| C30 | Catalog products/plans; purchase → coach | done | `apps/api/src/routes/shop.ts`; web catalog + order | none; e2e planned |
| C31 | Purchase history | done | `GET /client/orders`; web invoices hydrate | none |
| C32 | Health declaration signature+consent+version | done | `invites.ts` + `health_declarations`; invite UI Live | none dedicated |
| C33 | Online client requirements at onboarding | done | `GET /invites/:token` `onlineRequirements`; invite UI | none |

---

## Coach/admin M1–M28

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| M1 | Client list search + filters | partial | `GET /coach/clients` `coach.ts`; web list Live, metrics stubbed | none |
| M2 | Row: status, adherence %, workouts/week, deviations | partial | list fields `adherence`, `workouts_week`, `overTarget` | none |
| M3 | Invite link/code WhatsApp/email | partial | `POST /coach/clients`, invite routes; web `invsend` Live, `newclient` Demo | none |
| M4 | Client card tabs + edit targets/program/menu | partial | `GET /coach/clients/:id` overview; **no PATCH** edit; UI demo | none |
| M5 | Activate/deactivate, transfer coaches | partial | `apps/api/src/routes/admin.ts` status/transfer; UI admin delete Partial, status orphan | none |
| M6 | Exercise library CRUD/search | partial | `GET /coach/exercises`; no create/update/delete API; UI demo | none |
| M7 | Bulk RepDB import + credit | partial | `POST /coach/import/exercises`; UI local-only | none |
| M8 | Workout templates + assign + customize | missing | tables `workout_templates*` + seed; no routes; UI demo | none |
| M9 | Exercise alternatives | partial | import auto-alts; no coach manage API; UI demo | none |
| M10 | Import program Excel/CSV | partial | `POST /coach/import/program` CSV; Excel not in API; UI orphan/local | none; `docs/import-formats.md` |
| M11 | Menu builder + auto-suggest alts | partial | suggest endpoint; menu import only; UI demo | none |
| M12 | Import menu Excel/CSV | partial | `POST /coach/import/menu` CSV; UI local | none |
| M13 | Central food DB ≥148, Hebrew, units | partial | foods table + search; seed **32**; web embedded ≥148 | none |
| M14 | Custom foods by coach | missing | schema `owner_type=coach`; only client `POST /client/foods` | none |
| M15 | Client targets + gap menu vs target | missing | targets on `clients`; no coach edit / gap API; UI demo | none |
| M16 | Auto weekly summary metrics | done | `apps/api/src/services/weekly-summary.ts`; worker compute; generate route | none; worker omits girthChanges vs API |
| M17 | PNG 1080px + logo | done | `renderSummaryPng` / worker sharp; UI local canvas also | none |
| M18 | Template variables + personal note | done | `gym_settings.summary_template`; `PATCH /coach/weekly-summaries/:id` | none |
| M19 | Send-all wa.me one-by-one | partial | `POST /coach/weekly-summaries/send-all`; web hooks exist but **no visible buttons** for gen/send-all | KPI grep `tests/kpi/kpi.test.ts` |
| M20 | Inactive excluded | done | generate + send-all filters; UI bcSheet filter | none |
| M21 | Coach notifications (all event types) | partial | `notifyCoach` on workout/meal/weight/girth/photo/book/cancel/buy; **no kcal deviation** | none |
| M22 | Notification center read + filter | partial | `GET /coach/notifications`; read Live; filter Partial | none |
| M23 | Plans / punch cards | partial | `POST /coach/plans` + catalog; coach CRUD UI demo | none |
| M24 | Products/shop images | partial | `POST /coach/products`; image keys; UI partial | none |
| M25 | Timetable series/cap 12/waitlist/cancel/attendance | partial | slots→classes, roster, attendance; no create series / cancel class API; coach UI demo | none |
| M26 | Branding logo/splash/gallery | partial | `admin/settings`, `POST /admin/branding/upload`; UI orphan | none |
| M27 | Permissions admin defines coach access | partial | `coach_permissions`; `PUT /admin/coaches/:id/permissions`; **not enforced** on writes; UI orphan | RLS touches table |
| M28 | Export CSV + delete client data | partial | `GET /admin/clients/export.csv`; `DELETE /admin/clients/:id`; export=roster not GDPR dump; delete incomplete; export UI orphan | none; e2e planned |

---

## §6 Data model

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §6-timestamps | Every table id, created_at, updated_at | partial | `apps/api/migrations/001_schema.sql` + triggers; some junctions lack timestamps | migrate in CI |
| §6-soft-delete | Soft delete for sensitive data | partial | `deleted_at` on users/clients/logs/photos/…; incomplete children; admin delete gaps | delete path untested |
| §6-entities | Spec entities present | done | migrations 001–003 (Users→AuditLog; class series=`class_slots`) | RLS tests |
| §6-rls | RLS client own / coach assigned | done | `002_rls.sql`; `apps/api/src/db/pool.ts` `withRls` | `rls.test.ts`, booking RLS |
| §6-dated-rows | Dated separate rows weight/girth/food | done | `measurements`, `food_logs` | RLS |

---

## §7 Architecture

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §7-api-door | API only door to data | done | `apps/api` Fastify; web via HTTP | CI build |
| §7-secrets | Keys only on server / env | done | `apps/api/src/config.ts`, `.env.example` | — |
| §7-pwa-rtl | Hebrew RTL PWA | partial | `apps/web` Vite + prototype; SW weak offline | none in api tests |
| §7-node-perms | Node+TS API, role perms API+DB | partial | Fastify TS + RLS + `requireAuth`; coach flags not applied | auth/RLS tests |
| §7-postgres | PostgreSQL + versioned migrations | done | `migrations/001–003`, `db/migrate.ts` | CI migrate |
| §7-s3 | S3-compatible; body photos private signed URLs | done | `apps/api/src/lib/s3.ts` | none |
| §7-worker | Task queue + worker | done | `lib/queue.ts` pg-boss; `apps/worker` | none |
| §7-docker | Docker Compose hosting | partial | `docker-compose.yml` + **`docker-compose.prod.yml` / staging** (ops) | CI services; prod compose untested in GHA |
| §7-envs | env dev/staging/prod + auto deploy after tests | partial | CI `ci.yml`; `.env.staging.example` / `.env.production.example`; no CD yet | CI |
| §7-backups | Daily encrypted + monthly restore test | partial | `scripts/backup-encrypted.sh`, `scripts/restore-drill.sh`, `docs/backup-restore.md` | manual drill |
| §7-monitoring | Uptime + error reporting | partial | `/health`; `LOG_LEVEL` / `SENTRY_DSN` / `ERROR_REPORT_URL` documented; hook may be pending | `scripts/smoke-health.sh` |
| §7-webpush | Web Push later | missing | deferred; see `docs/integrations-owner.md` | — |

---

## §8 Integrations

| ID | Requirement | Status | Where | Tested how |
|----|-------------|--------|-------|------------|
| §8-email | Email MVP invite + OTP | partial | `apps/api/src/lib/mail.ts`; summaries via wa.me not email | `auth.test.ts` |
| §8-wa-me | WhatsApp MVP wa.me | done | invite + weekly send-all links | none |
| §8-wa-business | WhatsApp Business API phase 2 | missing | stub/docs only `docs/integrations-owner.md` | — |
| §8-payments | Payments phase 2 | missing | `payments` unused; orders `recorded` | — |
| §8-ai | AI nutrition phase 2/3 | missing | rule parser only | parse unit test |
| §8-push | Push phase 2 | missing | — | — |
| §8-steps | Steps manual until watch | done | `measurements` mtype `steps` | none |
| §8-exercisedb | RepDB / free-exercise-db + credit | partial | import + credit; seed ≠ full 701 | none |
| §8-backup-store | Backups storage choice | partial | R2 via `BACKUP_S3_*` scripts/docs | manual |

---

## KPI checks (automated)

| KPI | Status | Where | Tested how |
|-----|--------|-------|------------|
| Booking ≤3 taps | done (flow) | schedule `data-a="book"` | `tests/kpi/kpi.test.ts` |
| Invite→home ≤3 min (≤6 actions) | done (step model) | invite complete in `main.ts` / invites API | `tests/kpi/kpi.test.ts` |
| Weekly summary zero typing | partial | generate + send-all routes + UI hooks; buttons missing | `tests/kpi/kpi.test.ts` grep |
| Home load ≤2.5s mobile | partial | `.lighthouserc.cjs` budgets | `npm run lighthouse:ci` (CI when Chrome available) |
