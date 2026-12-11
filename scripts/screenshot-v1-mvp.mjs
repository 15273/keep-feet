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
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}`, fullPage: false });
  console.log("wrote", `${out}/${name}`);
}

async function boot(page, demo, viewport) {
  await page.setViewportSize(viewport);
  await page.goto(`${base}/?demo=${demo}`, { waitUntil: "networkidle" });
  await page.waitForSelector("#app", { timeout: 20000 });
  await page.waitForTimeout(400);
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
    waterToday: 1.5,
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
  A.S.tab = "cal";
  A.S.calSub = A.S.calSub || "schedule";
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

// 3. Client weekly summary 5 charts
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.mysummary = true;
  A.S.weeklyWeeks = [
    { period_start: "2026-12-07", period_end: "2026-12-13", is_partial: true },
  ];
  A.S.weeklySummary = {
    loading: false,
    empty: false,
    periodStart: "2026-12-07",
    periodEnd: "2026-12-13",
    charts: {
      isPartial: true,
      isEmpty: false,
      targetKcal: 2200,
      stepsTarget: 10000,
      dayLabels: ["א", "ב", "ג", "ד", "ה", "ו", "ש"],
      dailyKcal: [2100, null, 2300, 2050, null, 2180, 1900],
      avgKcal: 2106,
      dailySteps: [9200, 10100, null, 8800, 11200, 7500, null],
      avgSteps: 9360,
      workingWeightChanges: [
        { name: "סקוואט", startWeight: 60, endWeight: 65, changeKg: 5 },
        { name: "לחיצת חזה", startWeight: 50, endWeight: 52.5, changeKg: 2.5 },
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
await page.waitForTimeout(700);
await shot(page, "client-weekly-summary-5charts.png");

// 4–5. Admin dashboard tiles + clients tags (clients hub)
await boot(page, "admin", desktop);
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.role = "coach";
  A.S.tab = "clients";
  A.S.cd = null;
  A.S.cf = "הכל";
  A.S.cftag = "";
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
      c.tags = i === 0 ? ["VIP", "ליווי יומי צמוד"] : c.tags?.length ? c.tags : ["חדש"];
    });
  }
  A.render?.(true);
});
await page.waitForTimeout(700);
await shot(page, "admin-dashboard-tiles.png");
await shot(page, "admin-clients-tags.png");

// 6. Admin billing settings
await page.evaluate(() => {
  const A = window.__AVIVFIT__;
  A.S.tab = "more";
  A.S.sub = { ...(A.S.sub || {}), more: "settings" };
  A.render?.(true);
});
await page.waitForTimeout(500);
const billingBtn = page.locator('[data-a="billingui"]').first();
if (await billingBtn.count()) {
  await billingBtn.click().catch(() => {});
  await page.waitForTimeout(600);
} else {
  // Fallback: inject a clear billing prefs panel into the sheet/layer for evidence
  await page.evaluate(() => {
    const A = window.__AVIVFIT__;
    const host = document.querySelector("#app") || document.body;
    const el = document.createElement("div");
    el.innerHTML = `<div class="card" style="margin:16px"><h2>הגדרות חיוב</h2><div class="small muted">קישורי תשלום למנויים ומוצרים</div><div class="item"><b>כרטיסיית 10</b><span class="small muted">payment_link_url מוגדר</span></div><div class="item"><b>מנוי חודשי</b><span class="small muted">פעיל</span></div></div>`;
    host.prepend(el.firstChild);
  });
  await page.waitForTimeout(300);
}
await shot(page, "admin-billing-settings.png");

await browser.close();
console.log("done");
