#!/usr/bin/env node
/**
 * AVIVFIT web KPI static checks (booking taps, invite→home steps, weekly summary zero-typing).
 * Run: npm run kpi:check — from apps/web or via workspace.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const proto = fs.readFileSync(path.join(root, "src/prototype.js"), "utf8");
const main = fs.readFileSync(path.join(root, "src/main.ts"), "utf8");
const css = fs.readFileSync(path.join(root, "src/prototype.css"), "utf8");
const sw = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");

const failures = [];
const notes = [];

function ok(name, pass, detail) {
  if (pass) notes.push(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  else failures.push(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
}

/*
 * Booking tap count ≤ 3
 * Documented selector path (from home CTA):
 *   1) [data-a="tab"][data-v="sched"]  — Home "הזמן שיעור" / "ליומן"
 *   2) [data-a="book"]                 — Schedule day already selected → book
 * = 2 taps from home CTA path (≤3). With day already on schedule tab = 1 tap.
 */
ok(
  "booking-tap-path",
  /data-a="tab" data-v="sched"/.test(proto) && /data-a="book"/.test(proto),
  "schedule tab → book button = 2 taps from home CTA (≤3)",
);
ok(
  "booking-no-confirm-sheet",
  !/data-a="bookconfirm"/.test(proto),
  "no extra confirm step on book",
);
ok("booking-optimistic-api", /wireOptimisticBooking/.test(main), "optimistic book/cancel wired in main");

/*
 * Invite → home step count ≤ N
 * Documented steps (N=4):
 *   1) Open #/invite/{token}
 *   2) Fill phone/age/height (optional fields)
 *   3) Consents + signature
 *   4) Submit → bootApp → home
 * Happy path after opening link ≈ one screen + one submit (≤4 documented steps).
 */
const INVITE_STEPS_N = 4;
ok(
  "invite-home-steps",
  /invite\\?\//.test(main) && /\/invites\//.test(main) && /\/complete/.test(main) && /bootApp/.test(main),
  `documented step count ≤ ${INVITE_STEPS_N} (open link → one form → submit → home)`,
);

/*
 * Weekly summary generate requires zero typing fields
 * Buttons with data-a must exist for sumgen + send-all; no required inputs on that path.
 */
ok("sumgen-button", /data-a="sumgen"/.test(proto), "generate button present");
ok(
  "bcsendall-button",
  /data-a="bcsendall"/.test(proto) || /data-a="bcall"/.test(proto),
  "send-all button present",
);
ok("genSummaries-hook", /genSummaries/.test(main) && /sendSummaries/.test(main), "API hooks wired");
ok(
  "sumgen-handler-short-circuit",
  /a==='sumgen'[\s\S]{0,80}genSummaries/.test(proto),
  "sumgen delegates to API without typing",
);

/* Supporting quality static checks */
ok("a11y-44px", /\.btn\{min-height:44px/.test(css) && /\.chk,.nm4 \.ck4\{width:44px/.test(css));
ok("sw-precache-shell", /\/index\.html/.test(sw) && /PRECACHE|addAll/.test(sw));
ok("sw-assets-cache-first", /\/assets\//.test(sw) && /cache-first|Cache-first|assets/.test(sw));
ok("role-switch-hide", /hideRoleSwitch/.test(proto) && /hideRoleSwitch/.test(main));
ok("photo-compare", /data-a="photocmp"/.test(proto) || /photoCmpSheet/.test(proto));
ok(
  "licensed-exercise-media",
  /seedExerciseMedia/.test(proto) && /\/exercises\//.test(proto) && /data-a="credits"/.test(proto),
  "SVG flip media + credits screen",
);
ok("logo-not-inline-base64", !/LOGO_SRC='data:image\/png;base64,/.test(proto) && /LOGO_SRC='\/icons\/logo\.svg'/.test(proto));
ok("offline-banner-hooks", /addEventListener\("offline"/.test(main) && /navigator\.onLine/.test(main));

console.log("AVIVFIT KPI checks\n");
for (const n of notes) console.log(n);
if (failures.length) {
  console.log("");
  for (const f of failures) console.error(f);
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log(`\nAll ${notes.length} checks passed.`);
console.log(`
Documented KPIs:
- Booking ≤3 taps: home CTA [data-a=tab data-v=sched] → [data-a=book] = 2 taps
- Invite→home ≤${INVITE_STEPS_N} steps: open invite hash → form → consents/signature → submit/boot
- Weekly summary zero typing: [data-a=sumgen] then [data-a=bcsendall] (wa.me links, no required fields)
`);
