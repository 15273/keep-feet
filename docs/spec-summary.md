# AVIVFIT client app – product spec (condensed from owner's Hebrew spec, 2026-12-10)

## 1. Goal
One client app for AVIVFIT (boutique gym, Be'er Sheva, max 12 trainees/hour, owner Aviv) replacing Nutrical (nutrition+workout tracking) and Boostup (booking+memberships), and auto-generating the weekly summary coaches now send manually per client. Principle: everything measured in numbers. Also online coaching (3 months, 1,500 ILS: menu, workout plan, tracking; starts with health declaration; requires kitchen scale, body scale, tape measure).
Pilot 5-10 clients. KPIs: >=70% log a meal 5+ days/week; 100% weekly summaries generated+sent without manual typing; coach time per summary <2 min; booking <=3 taps; home screen load <=2.5s on mobile; invite->home <=3 min.
The prototype.html (single-file, in-memory data) is the BINDING visual and behavioural spec.

## 2. Roles
client (own data only), coach (assigned clients; shared libraries by permission), admin (Aviv; everything: coaches, pricing, plans, products, timetable, message template, finance reports, export). Active client = valid membership; expired => inactive, red everywhere, excluded from broadcasts and weekly summary, history kept.
Onboarding: coach creates client and invites by link or code; client fills details + health declaration, accepts terms + consent to process medical data, only then enters. No open self-signup.

## 3. MVP scope (pilot)
- Auth: invite link, health declaration, email one-time-code login.
- Nutrition: menu with alternatives, food DB, "ate it", manual food add, free-text meal (rule-based in MVP; AI in phase 2).
- Workouts: program, exercise DB, active workout + mark done, weight history, exercise alternatives.
- Measurements: weight, girths, body photos, graphs.
- Weekly summary: auto-generated, image + text, one-click send to all active (MVP: wa.me links one by one).
- Booking & memberships: timetable, book/cancel, waitlist, punch-card limits.
- Shop: catalog of products and plans, price, order recorded (NO real charge).
- Notifications: in-app for coach.
- Admin: basic data export.
Later phases: WhatsApp invites/API, Google/Apple login, AI text/photo food, barcode, licensed animations, push, watch/Health steps, payments/invoices/standing orders, revenue reports.
Out of scope: separate coach app (coach panel is web), community/chat, in-app marketing.

## 4. Client requirements (Hebrew, full RTL, mobile-first, prototype works up to 440px)
C1 bottom nav 5 tabs: home, schedule, workout, nutrition, progress. C2 home: name, membership + expiry, next workout with Start, daily summary (calories, steps, workouts/week). C3 floating + on home/nutrition/progress opens add-to-log menu. C4 no nav during active workout (full-screen).
C5 classes by day strip: time, coach, participants of 12, free spots. C6 one-tap booking; cancel until coach-set cutoff (default 1h). C7 plan limits per day/month/total; block with clear message. C8 full class -> waitlist + notify when spot frees. C9 my upcoming bookings with cancel.
C10 personal program split into days, ordered exercises. C11 exercise: name, animation or 2 alternating images, main muscle, equipment, sets, reps, rest, step instructions, weight history of last 8 sessions. C12 active workout: current exercise, progress bar, weight+reps per set, done per set. C13 auto rest timer after set done. C14 swap exercise from coach-defined alternatives (default same muscle group), logged. C15 finishing workout creates history + notifies coach.
C16 daily menu by meals: name, time, items with qty, kcal, protein, carbs, fat. C17 per-item alternatives (coach-defined + auto-suggested); one-tap swap updates totals. C18 "ate it" per item and meal; actual vs target (kcal ring + 3 macro bars). C19 add food from DB (Hebrew search; units gram, cup, tbsp, slice, unit) or personal food saved to client's DB. C20 free-text meal (rules + food DB in MVP; AI on server later). C21 photo meal (phase 3; MVP upload photo + add ingredients manually).
C22 + menu: text meal, photo meal, new weigh-in, new measurement, body photo. C23 weight kg (20-400), dated, updates graph, coach notified. C24 measurement: area from coach list, cm. C25 body photo from gallery, client-side compress to ~700px, dated, visible only to client + assigned coach.
C26 graphs for weight and each girth with change from first point and from last week. C27 per-exercise weight graph. C28 photo album by date + before/after compare.
C29 current membership: type, expiry, entries left; red border on home when expired. C30 catalog of products and plans (image, price, description); MVP purchase recorded and passed to coach. C31 purchase history.
C32 digital health declaration with signature+consent, stored with timestamp and text version. C33 online client sees requirements list at onboarding.

## 5. Coach/admin (wide screen up to 980px in prototype, also phone)
M1 client list with search + filters (all, over target, didn't train, membership, inactive). M2 row: membership status green/red, % target adherence, workouts this week, deviations. M3 invite new client (link/code for WhatsApp/email). M4 client card tabs: overview, workouts, nutrition, measurements & photos, membership; edit nutrition targets, program, menu. M5 activate/deactivate, transfer between coaches.
M6 exercise library (name, muscle group, equipment, sets, reps, rest, instructions, media, alternatives; search/filter by muscle). M7 bulk import of free library: exercises.json + images folder; start+peak images alternate; show source credit (RepDB) wherever media shown. M8 workout templates, assign to client with per-client customization. M9 exercise alternatives (default same muscle). M10 import program from Excel/CSV (format TBD from sample files).
M11 menu builder: meals, items with qty, alternatives, auto-suggest alternatives by close kcal/macros. M12 import menu from Excel/CSV. M13 central food DB (>=148 items in prototype; real version based on official Israeli source), Hebrew search, units and grams per unit. M14 custom foods by coach. M15 client nutrition targets (kcal + macro split); show gap menu vs target.
M16 auto weekly summary per active client: daily kcal vs target, averages, steps, workouts done, working weights, body weight change, girths. M17 output PNG 1080px wide with logo + text. M18 coach-defined message template with variables (name, dates, calories, target, deviations, steps, workouts, weight, change, note) + personal note per client. M19 send to all active in one click (MVP: open WhatsApp one after another via wa.me; phase 2 WhatsApp Business API). M20 inactive excluded.
M21 coach notifications: workout done, meal logged, weigh-in, measurement, new photo, kcal deviation, booking/cancel. M22 notification center with read state, filter by client.
M23 plans and punch cards: price, type (period or punch card), entry limits per day/week/month, validity. M24 products/shop incl. images. M25 timetable: class or series, capacity up to 12, waitlist, cancellations, attendance. M26 branding: logo, splash, gallery, images for programs/products. M27 permissions: admin defines coaches and what each can see/edit. M28 export client data CSV on request, and delete client + data on request.

## 6. Data model (PostgreSQL)
Every table: id, created_at, updated_at; soft delete for sensitive data.
User(name, phone, email, role, status); Client(age, height, nutrition targets kcal/protein/carbs/fat, type gym|online, onboarding history; -> User, assigned coach, active membership); HealthDeclaration(answers, timestamp, text version, signature); Invite(unique code, link, expiry, status sent|opened|accepted); Plan(name, price, type period|punch, months, entry limits day/week/month/total, image); Membership(start, end, entries left, status); Class(date, time, coach, capacity default 12, cancelled); Booking(status confirmed|waitlist|cancelled, cancel time, attendance); Exercise(name, muscle group, equipment, instructions, media files, source+credit; alternatives many-to-many); Template(name, days, exercises with sets/reps/rest); Program(copy of template or custom, personal swaps); WorkoutLog(date, exercise, swap, sets weight+reps); Food(name, kcal/protein/carbs/fat per 100g, unit + unit weight, source, owner central|client); Menu/Meal/MenuItem(meal name+time, qty g, alternatives); FoodLog(date, meal, food, actual qty, source menu|manual|text|photo); Measurement(date, type weight|girth by area|steps, value, source manual|watch); ProgressPhoto(date, private-storage file, angle front|side|back); Notification(type, content, recipient, read, link to source entity); WeeklySummary(period, computed data, image, sent text, channel, send status); Order & Payment(items, amount, status, processor id, invoice); AuditLog(who, what, when, which record).
Row Level Security at DB level: client sees own rows, coach sees assigned clients. Weights, girths, food log as separate dated rows.

## 7. Architecture (developer may swap a component with justification)
API server is the only door to data; clients never talk to DB or external services; AI/WhatsApp/payment keys only on server.
Client: installable Hebrew RTL PWA, starting from the prototype (native iOS/Android only after pilot). Server: Node.js + TypeScript API, role permissions in API layer and DB. DB: PostgreSQL with RLS, versioned migrations. Media: S3-compatible storage; body photos separate, short-lived signed URLs. Jobs: task queue + background worker (weekly summaries, notifications, cleanup). Hosting: Netcup VPS with Docker Compose; Cloudflare account owned by Aviv (DNS + WAF). Environments: dev, staging, prod; auto deploy after tests. Backups: daily encrypted off-server; monthly restore test. Monitoring: uptime + error reporting. Notifications: Web Push later.

## 8. Integrations (all server-side, keys in env vars, never in code)
Email (MVP): invites, summaries, login codes via business email provider with verified domain (current business address Avivfit@gmail.com; provider TBD). WhatsApp: MVP wa.me link with prefilled text; phase 2 Business API with Meta-approved templates + opt-in. Payments: phase 2, Israeli processor TBD. AI nutrition: phase 2/3. Push: phase 2 (iOS PWA push only after home-screen install). Steps: phase 2/3, manual entry until then. Exercise DB (MVP): import from RepDB (701 exercises, free license with credit) or free-exercise-db; verify license; do NOT copy media from Nutrical or Gym Visual. Backups storage: developer's choice (can use Aviv's Cloudflare).

(Sections 9-10 of the original spec, including what in the prototype is real vs demo and sample Excel/CSV files, were not provided yet.)
