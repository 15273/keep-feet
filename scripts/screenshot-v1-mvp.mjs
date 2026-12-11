#!/usr/bin/env node
/**
 * Capture the 6 AVIVFIT v1.0 MVP acceptance screenshots into /opt/cursor/artifacts/.
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const out = "/opt/cursor/artifacts";
const base = process.env.SHOT_BASE || "http://127.0.0.1:5173";
mkdirSync(out, { recursive: true });

async function shot(page, name) {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${name}`, fullPage: false });
  console.log("wrote", `${out}/${name}`);
}

async function boot(page, demo, viewport) {
  await page.setViewportSize(viewport);
  await page.goto(`${base}/?demo=${demo}&_=${Date.now()}`, { waitUntil: "networkidle" });
  await page.waitForSelector("#app", { timeout: 20000 });
  await page.waitForTimeout(500);
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  locale: "he-IL",
  colorScheme: "dark",
});
const page = await context.newPage();
page.setDefaultTimeout(25000);

const mobile = { width: 390, height: 844 };
const desktop = { width: 1280, height: 900 };

// 1. Client home (dark)
await boot(page, "visual", mobile);
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  if (!A) return;
  A.S.role = "client";
  A.S.tab = "home";
  A.S.mysummary = false;
  A.S.liveHome = {
    ...(A.S.liveHome || {}),
    waterToday: 2,
    waterTarget: 3,
    loggingStreak: 4,
    stepsYesterday: 8200,
    stepsTarget: 10000,
    workoutsThisWeek: 2,
    workoutsPlan: 3,
    coach: { name: "אביב", phone: "0501234567", whatsappUrl: "https://wa.me/972501234567" },
  };
  A.render?.(true);
});
await page.waitForTimeout(500);
await shot(page, "client-home-dark.png");

// 2. Client calendar membership
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.mysummary = false;
  A.S.tab = "sched";
  A.S.sub = { ...(A.S.sub || {}), sched: "classes" };
  A.S.membershipCard = {
    typeLabel: "כרטיסייה",
    planName: "כרטיסיית 10 כניסות",
    status: "active",
    badge: "פעיל",
    bigNumber: 7,
    bigLabel: "כניסות נותרו",
    progress: 0.3,
    endsAt: "2027-03-15",
    daysLeft: 94,
  };
  A.render?.(true);
});
await page.waitForTimeout(500);
await shot(page, "client-calendar-membership.png");

// 3. Client weekly summary — 5 logged days (>= min 4) => NOT partial; gaps labeled לא תועד
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.mysummary = true;
  A.S.weeklyWeeks = [
    { period_start: "2026-12-07", period_end: "2026-12-13", is_partial: false },
  ];
  A.S.weeklySummary = {
    loading: false,
    empty: false,
    minLoggedDays: 4,
    periodStart: "2026-12-07",
    periodEnd: "2026-12-13",
    charts: {
      isPartial: false,
      loggedKcalDays: 5,
      minLoggedDays: 4,
      isEmpty: false,
      targetKcal: 2200,
      stepsTarget: 10000,
      dayLabels: ["א", "ב", "ג", "ד", "ה", "ו", "ש"],
      dailyKcal: [2100, null, 2300, 2050, null, 2180, 1900],
      avgKcal: 2106,
      dailySteps: [9200, 10100, null, 8800, 11200, 7500, null],
      avgSteps: 9360,
      workingWeightChanges: [
        { name: "סקוואט", startWeight: 60, endWeight: 65, changeKg: 5, changePct: 8.3 },
        { name: "לחיצת חזה", startWeight: 50, endWeight: 52.5, changeKg: 2.5, changePct: 5 },
      ],
      dailyBodyWeight: [78.2, 78.0, 77.9, 77.8, 77.6, 77.5, 77.4],
      bodyWeight: 77.4,
      bodyWeightChange: -0.8,
      girthChanges: [
        { area: "מותן", from: 84, to: 82, change: -2, measuredThisWeek: true, latestDate: "11/12" },
        { area: "חזה", from: 98, to: 98, change: 0, measuredThisWeek: false, latestDate: "01/12" },
      ],
    },
    summary: { chartUrls: {}, blurbs: {} },
  };
  A.render?.(true);
});
await page.waitForTimeout(800);
await shot(page, "client-weekly-summary-5charts.png");

// 4. Admin dashboard tiles (clients hub, no tag filter)
await boot(page, "admin", desktop);
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.role = "coach";
  A.S.tab = "clients";
  A.S.cd = null;
  A.S.cf = "הכל";
  A.S.cftag = "";
  A.S.bcSel = {};
  A.S.dashTiles = [
    { label: "לקוחות פעילים", value: 12, filter: "הכל" },
    { label: "מנויים לסיום", value: 3, filter: "מנוי" },
    { label: "חרגו מיעד הקלוריות", value: 2, filter: "חרגו" },
    { label: "לא התאמנו השבוע", value: 4, filter: "לא התאמנו" },
    { label: "חיובים החודש", value: "₪4,200", filter: "הכל" },
    { label: "חובות פתוחים", value: 1, filter: "הכל" },
  ];
  const list = A.CL || window.CL;
  if (Array.isArray(list)) {
    list.forEach((c, i) => {
      if (c.n === "נועם" || c.id === "c0") c.tags = ["VIP", "ליווי יומי צמוד"];
      else if (!c.tags?.length) c.tags = i % 2 ? ["חדש"] : ["VIP"];
    });
  }
  if (A.LIB?.plans?.[0]) A.LIB.plans[0].paymentLinkUrl = "https://pay.example/plan1";
  A.render?.(true);
});
await page.waitForTimeout(700);
await shot(page, "admin-dashboard-tiles.png");

// 5. Admin clients tags — distinct: VIP filter + multi-select active
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.tab = "clients";
  A.S.cftag = "VIP";
  A.S.cf = "הכל";
  const list = A.CL || window.CL;
  A.S.bcSel = {};
  if (Array.isArray(list)) {
    list.forEach((c) => {
      if ((c.tags || []).includes("VIP")) A.S.bcSel[c.id] = true;
    });
  }
  A.render?.(true);
});
await page.waitForTimeout(700);
await shot(page, "admin-clients-tags.png");

// 6. Admin billing settings — עסק / חיובים ותוקף (never above header)
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.tab = "biz";
  A.S.sub = { ...(A.S.sub || {}), biz: "bill" };
  A.S.settings = A.S.settings || {};
  A.S.settings.bizPrefs = {
    nutrition_targets: true,
    portion_split: true,
    hide_meal_times: false,
    hide_workout_days: false,
    clients_choose_workout: false,
    self_body_fat: true,
    screenshot_protection: false,
    min_logged_days: 4,
  };
  if (A.LIB?.plans) {
    A.LIB.plans.forEach((p, i) => {
      if (i === 0) p.paymentLinkUrl = "https://pay.example/card10";
      if (i === 1) p.paymentLinkUrl = "https://pay.example/monthly";
    });
  }
  A.render?.(true);
});
await page.waitForTimeout(800);
await shot(page, "admin-billing-settings.png");

await browser.close();
console.log("done");
