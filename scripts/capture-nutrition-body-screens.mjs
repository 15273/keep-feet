/**
 * Capture desktop + 375px screenshots for nutrition/body tracking flows.
 * Requires API (:3000) + web (:5173) running.
 */
import { chromium } from "@playwright/test";
import { mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = process.env.PUBLIC_API_URL || "http://localhost:3000";
const WEB = process.env.PUBLIC_WEB_URL || "http://localhost:5173";
const outDir = "/opt/cursor/artifacts";

async function mintToken(email) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const req = await fetch(`${API}/auth/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const j = await req.json();
    if (req.status === 429) {
      await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
      continue;
    }
    if (!j.devCode) throw new Error(`no devCode for ${email}: ${JSON.stringify(j)}`);
    const ver = await fetch(`${API}/auth/verify-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code: j.devCode }),
    });
    const v = await ver.json();
    if (!v.token) throw new Error(`verify failed: ${JSON.stringify(v)}`);
    return v.token;
  }
  throw new Error(`OTP rate-limited for ${email}`);
}

async function login(page, email) {
  const token = await mintToken(email);
  await page.goto(WEB + "/");
  await page.evaluate((t) => localStorage.setItem("avivfit_token", t), token);
  await page.reload();
  await page.locator("#nav button").first().waitFor({ state: "visible", timeout: 30_000 });
}

async function shot(page, name) {
  const path = join(outDir, name);
  await page.screenshot({ path, fullPage: false });
  const s = await stat(path);
  console.log("saved", path, "bytes", s.size);
}

async function withViewport(browser, size, fn) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1,
    locale: "he-IL",
  });
  const page = await context.newPage();
  try {
    await fn(page, size.width <= 400 ? "mobile" : "desktop");
  } finally {
    await context.close();
  }
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true });

for (const size of [
  { width: 1280, height: 900 },
  { width: 375, height: 812 },
]) {
  const label = size.width <= 400 ? "375" : "desktop";

  await withViewport(browser, size, async (page) => {
    await login(page, "client@avivfit.local");
    await page.locator('#nav [data-a="tab"][data-v="nut"]').click();
    await page.waitForTimeout(900);
    await page.locator('[data-a="nutperiod"][data-v="week"]').click();
    await page.waitForTimeout(900);
    await page.locator("#nut-report").waitFor({ state: "visible", timeout: 15_000 });
    await shot(page, `client-nutrition-report-${label}.png`);

    await page.locator('#nav [data-a="tab"][data-v="prog"]').click();
    await page.waitForTimeout(900);
    await page.locator('[data-a="sub-prog"][data-v="weight"]').click().catch(() => undefined);
    await page.waitForTimeout(500);
    await page.locator("svg.chart").first().waitFor({ state: "visible", timeout: 15_000 });
    await shot(page, `client-body-charts-${label}.png`);

    const add = page.locator("#newval");
    if (await add.isVisible().catch(() => false)) {
      await add.fill("80.8");
      const bf = page.locator("#newbf");
      if (await bf.isVisible().catch(() => false)) await bf.fill("17.9");
      await shot(page, `client-body-entry-${label}.png`);
    }
  });

  await withViewport(browser, size, async (page) => {
    await login(page, "coach@avivfit.local");
    await page.locator('#nav [data-a="tab"][data-v="clients"]').click().catch(() => undefined);
    await page.waitForTimeout(700);
    const row = page.locator("[data-a='cdopen']").filter({ hasText: /נועם/i }).first();
    await row.click({ timeout: 15_000 });
    await page.waitForTimeout(1200);

    const nut = page.locator('[data-a="cdtab"][data-v="nut"]').first();
    await nut.click();
    await page.waitForTimeout(900);
    await page.locator('[data-a="cdnutperiod"][data-v="week"]').click().catch(() => undefined);
    await page.waitForTimeout(700);
    await page.locator("#coach-nut-report").waitFor({ state: "visible", timeout: 15_000 });
    await shot(page, `coach-client-nutrition-report-${label}.png`);

    // Measurements tab — wait for מדדים-specific content (not nutrition report)
    const body = page.locator('[data-a="cdtab"][data-v="body"]').first();
    await body.click();
    await page.waitForTimeout(500);
    await page.locator(".coach-body-tiles, h2:has-text('שקילות')").first().waitFor({
      state: "visible",
      timeout: 15_000,
    });
    // Ensure nutrition report is gone from the view
    const nutStill = await page.locator("#coach-nut-report").isVisible().catch(() => false);
    if (nutStill) {
      await body.click();
      await page.waitForTimeout(800);
      await page.locator("h2:has-text('שקילות')").first().waitFor({ state: "visible", timeout: 10_000 });
    }
    await shot(page, `coach-client-body-${label}.png`);
  });
}

await browser.close();
console.log("done");
