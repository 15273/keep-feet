#!/usr/bin/env node
import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const out = "/opt/cursor/artifacts";
mkdirSync(out, { recursive: true });

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: false });
  console.log("wrote", name);
}

async function walk(page, tag) {
  // Clients
  await page.locator('[data-a="tab"][data-v="clients"]').first().click().catch(() => {});
  await shot(page, `admin_clients_${tag}`);

  // Library
  await page.locator('[data-a="tab"][data-v="train"]').first().click().catch(() => {});
  await page.locator('[data-a="sub-lib"][data-v="ex"]').first().click().catch(() => {});
  await shot(page, `admin_exercise_library_${tag}`);

  // Biz / plans
  await page.locator('[data-a="tab"][data-v="biz"]').first().click().catch(() => {});
  await page.locator('[data-a="sub-biz"][data-v="plans"]').first().click().catch(() => {});
  await shot(page, `admin_plans_${tag}`);

  await page.locator('[data-a="sub-biz"][data-v="shop"]').first().click().catch(() => {});
  await shot(page, `admin_shop_${tag}`);

  await page.locator('[data-a="sub-biz"][data-v="media"]').first().click().catch(() => {});
  await shot(page, `admin_branding_media_${tag}`);

  // Branding sheet
  const branding = page.locator('[data-a="brandingui"]').first();
  if (await branding.count()) {
    await branding.click();
    await page.waitForTimeout(500);
    await shot(page, `admin_branding_sheet_${tag}`);
    await page.locator('[data-a="closesheet"]').first().click().catch(() => {});
  }

  // Permissions
  await page.locator('[data-a="tab"][data-v="biz"]').first().click().catch(() => {});
  await page.locator('[data-a="sub-biz"][data-v="media"]').first().click().catch(() => {});
  const perms = page.locator('[data-a="permsui"]').first();
  if (await perms.count()) {
    await perms.click();
    await page.waitForTimeout(600);
    await shot(page, `admin_permissions_${tag}`);
    await page.locator('[data-a="closesheet"]').first().click().catch(() => {});
  }

  // Classes
  await page.locator('[data-a="tab"][data-v="cls"]').first().click().catch(() => {});
  await shot(page, `admin_classes_${tag}`);

  // Client detail (export/delete)
  await page.locator('[data-a="tab"][data-v="clients"]').first().click().catch(() => {});
  const card = page.locator('[data-a="cdopen"]').first();
  if (await card.count()) {
    await card.click();
    await page.waitForTimeout(500);
    await shot(page, `admin_client_detail_${tag}`);
  }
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
  page.setDefaultTimeout(20000);
  await page.goto("http://127.0.0.1:4173/?demo=coach", { waitUntil: "networkidle" });
  await page.waitForSelector("#app", { timeout: 15000 });
  // Switch to coach if needed
  const coachBtn = page.locator('[data-a="role"][data-v="coach"]').first();
  if (await coachBtn.count()) await coachBtn.click();
  await page.waitForTimeout(600);
  await walk(page, tag);
  await context.close();
}

await browser.close();
console.log("admin screenshots done");
