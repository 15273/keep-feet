#!/usr/bin/env node
/**
 * Retake key screenshots proving OED library (300+) + media + food search.
 * Requires: API on :3000 (serves /media), Vite preview/dev on :4173 with /media proxy.
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const out = "/opt/cursor/artifacts";
const base = process.env.SHOT_BASE || "http://127.0.0.1:4173";
mkdirSync(out, { recursive: true });

async function shot(page, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: false });
  console.log("wrote", name);
}

async function waitImg(page, sel) {
  const img = page.locator(sel).first();
  await img.waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(
    (s) => {
      const el = document.querySelector(s);
      return el && el.naturalWidth > 0;
    },
    sel,
    { timeout: 15000 },
  );
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

for (const [tag, viewport] of [
  ["375", { width: 375, height: 812 }],
  ["desktop", { width: 1100, height: 900 }],
]) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: tag === "375" ? 2 : 1,
    locale: "he-IL",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);

  // --- Coach exercise library (300 + WebP) ---
  await page.goto(`${base}/?demo=coach`, { waitUntil: "networkidle" });
  await page.waitForSelector("#app", { timeout: 15000 });
  await page.locator('[data-a="tab"][data-v="train"]').first().click().catch(() => {});
  await page.locator('[data-a="sub-lib"][data-v="ex"]').first().click().catch(() => {});
  await page.waitForTimeout(900);
  await waitImg(page, "#liblist img.webp-anim, #liblist .ex-media img, #liblist img");
  await shot(page, `admin_exercise_library_${tag}`);

  // --- Client workout with animation ---
  await page.goto(`${base}/?demo=visual`, { waitUntil: "networkidle" });
  await page.waitForSelector("#app");
  await page.locator('[data-a="tab"][data-v="work"]').first().click();
  await page.waitForTimeout(500);
  const open = page.locator('[data-a="open"]').first();
  if (await open.count()) await open.click();
  await page.waitForTimeout(500);
  await shot(page, `client_workout_${tag}`);
  const detail = page.locator('[data-a="exdetail"]').first();
  if (await detail.count()) {
    await detail.click();
    await page.waitForTimeout(800);
    await waitImg(page, "img.webp-anim, .ex-media img, .flipbox img").catch(() => {});
    await shot(page, `client_workout_detail_${tag}`);
    await page.locator('[data-a="closedetail"]').first().click().catch(() => {});
  }

  // --- Nutrition / food search (FAB → text meal → datalist from foods/seed.json) ---
  await page.goto(`${base}/?demo=visual`, { waitUntil: "networkidle" });
  await page.waitForSelector("#app");
  await page.locator('[data-a="tab"][data-v="nut"]').first().click();
  await page.waitForTimeout(400);
  await page.locator("#fab").click();
  await page.locator('[data-a="lgtext"]').click();
  await page.waitForTimeout(500);
  const foodInput = page.locator("#lg-food");
  await foodInput.waitFor({ state: "visible", timeout: 10000 });
  await foodInput.fill("חלב");
  await page.waitForTimeout(600);
  await shot(page, `client_food_search_${tag}`);

  await context.close();
}

await browser.close();
console.log("screenshots done →", out);
