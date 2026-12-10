import { test, expect } from "@playwright/test";
import { loginWithOtp, SEED } from "../helpers/auth.js";
import { requireStack } from "../helpers/stack.js";

test.describe.configure({ mode: "serial" });

let stackUp = false;

test.beforeAll(async () => {
  stackUp = await requireStack();
  if (!stackUp) console.warn("[e2e] stack down — nutrition-body tests skip");
});

test.beforeEach(async () => {
  test.skip(!stackUp, "Local stack (api+web) not running");
});

async function clientTab(page: import("@playwright/test").Page, v: string) {
  const tab = page.locator(`#nav [data-a="tab"][data-v="${v}"]`).first();
  await expect(tab).toBeVisible({ timeout: 15_000 });
  await tab.click();
}

test("client nutrition report periods + remaining macros", async ({ page }) => {
  await loginWithOtp(page, SEED.client);
  await clientTab(page, "nut");
  await expect(page.locator("#nut-report, .nut-report, .nsum").first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/נותרו|חריגה|קק״ל/).first()).toBeVisible();
  const week = page.locator('[data-a="nutperiod"][data-v="week"]').first();
  if (await week.isVisible().catch(() => false)) {
    await week.click();
    await expect(page.locator("#main")).toBeVisible();
  }
  const month = page.locator('[data-a="nutperiod"][data-v="month"]').first();
  if (await month.isVisible().catch(() => false)) await month.click();
});

test("client body tracking weigh-in with optional body fat + charts", async ({ page }) => {
  await loginWithOtp(page, SEED.client);
  await clientTab(page, "prog");
  await expect(page.getByText(/משקל|BMI|היקפים/).first()).toBeVisible({ timeout: 15_000 });
  // Prefer in-page weight entry (avoids FAB sheet overlay click races).
  const weightVal = page.locator("#newval").first();
  if (await weightVal.isVisible({ timeout: 5000 }).catch(() => false)) {
    await weightVal.fill("81.2");
    const bf = page.locator("#newbf").first();
    if (await bf.isVisible().catch(() => false)) await bf.fill("18.2");
    await page.locator('[data-a="addval"]').first().click();
  } else {
    const fab = page.locator('[data-a="fab"], .fab').first();
    if (await fab.isVisible().catch(() => false)) {
      await fab.click();
      const weigh = page.locator('[data-a="weigh"], button:has-text("שקילה")').first();
      if (await weigh.isVisible().catch(() => false)) {
        await weigh.click();
        await page.locator("#wg-v").fill("81.2");
        const bf = page.locator("#wg-bf").first();
        if (await bf.isVisible().catch(() => false)) await bf.fill("18.2");
        await page.locator('.sheet [data-a="wgsave"]').click({ force: true });
      }
    }
  }
  await expect(page.getByText(/BMI|שומן|משקל/).first()).toBeVisible();
  const girthTab = page.locator('[data-a="sub-prog"][data-v="girth"]').first();
  if (await girthTab.isVisible().catch(() => false)) await girthTab.click();
  await expect(page.locator("#main")).toBeVisible();
});

test("coach client nutrition report + body tab", async ({ page }) => {
  await loginWithOtp(page, SEED.coach);
  await clientTab(page, "clients");
  await expect(page.getByText(/דגשי תזונה|בלי תיעוד|לקוחות/).first()).toBeVisible({
    timeout: 15_000,
  });
  const row = page.locator("[data-a='cdopen']").filter({ hasText: /נועם/i }).first();
  if (await row.isVisible({ timeout: 10_000 }).catch(() => false)) {
    await row.click();
    const nut = page.locator('[data-a="cdtab"][data-v="nut"]').first();
    if (await nut.isVisible().catch(() => false)) {
      await nut.click();
      await expect(page.locator("#coach-nut-report, .coach-nut-report").first()).toBeVisible({
        timeout: 10_000,
      });
    }
    const body = page.locator('[data-a="cdtab"][data-v="body"]').first();
    if (await body.isVisible().catch(() => false)) {
      await body.click();
      await expect(page.getByText(/BMI|שומן|תזכורת/).first()).toBeVisible();
    }
  }
});
