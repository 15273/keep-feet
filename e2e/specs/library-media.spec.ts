import { test, expect } from "@playwright/test";

/**
 * Ensures the coach exercise library shows the full OED set (~300) with working WebP thumbs.
 * Relies on Vite (dev/preview) proxying /media → API static, and /exercises/library.json.
 */
test.describe("OED library + media", () => {
  test("coach library shows >=300 exercises and first thumb loads", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto("/?demo=coach", { waitUntil: "networkidle" });
    await expect(page.locator("#app")).toBeVisible();

    // Demo coach boots on train → exercise library
    await page.locator('[data-a="tab"][data-v="train"]').first().click().catch(() => undefined);
    await page.locator('[data-a="sub-lib"][data-v="ex"]').first().click().catch(() => undefined);
    await page.waitForTimeout(800);

    const countLabel = page.locator(".small.muted").filter({ hasText: /תרגילים/ }).first();
    await expect(countLabel).toBeVisible();
    const text = (await countLabel.textContent()) || "";
    const n = Number((text.match(/(\d+)/) || [])[1] || 0);
    expect(n, `library count label: ${text}`).toBeGreaterThanOrEqual(300);

    const cards = page.locator("#liblist .ex-card, #liblist .libitem, .ex-card");
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(20);

    const img = cards.first().locator("img.webp-anim, img.webp-still, .thumb-media img, .ex-media img").first();
    await expect(img).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => img.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 15_000 })
      .toBeGreaterThan(0);
  });

  test("client workout card shows OED animation", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/?demo=visual", { waitUntil: "networkidle" });
    await expect(page.locator("#app")).toBeVisible();
    await page.locator('[data-a="tab"][data-v="work"]').first().click();
    await page.waitForTimeout(500);
    const open = page.locator('[data-a="open"]').first();
    if (await open.count()) await open.click();
    await page.waitForTimeout(600);
    const detail = page.locator('[data-a="exdetail"]').first();
    if (await detail.count()) await detail.click();
    await page.waitForTimeout(800);
    const anim = page.locator("img.webp-anim, .ex-media img, .flipbox img").first();
    await expect(anim).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => anim.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 15_000 })
      .toBeGreaterThan(0);
  });

  test("nutrition food search finds Hebrew foods", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/?demo=visual", { waitUntil: "networkidle" });
    await expect(page.locator("#app")).toBeVisible();
    await page.locator('[data-a="tab"][data-v="nut"]').first().click();
    await page.waitForTimeout(400);
    // FAB → text meal log → #lg-food datalist (offline foods/seed.json)
    const fab = page.locator("#fab");
    await expect(fab).toBeVisible({ timeout: 10_000 });
    await fab.click();
    await page.locator('[data-a="lgtext"]').click();
    await page.waitForTimeout(400);
    const foodInput = page.locator("#lg-food");
    await expect(foodInput).toBeVisible({ timeout: 10_000 });
    await foodInput.fill("חלב");
    await page.waitForTimeout(300);
    const hasMatch = await page.evaluate(() => {
      const dl = document.querySelector("#foodlist2");
      if (!dl) return false;
      return Array.from(dl.querySelectorAll("option")).some((o) => (o.value || "").includes("חלב"));
    });
    expect(hasMatch).toBe(true);
    const foodCount = await page.evaluate(() => window.__AVIVFIT__?.FOODS?.length || 0);
    expect(foodCount).toBeGreaterThanOrEqual(100);
  });
});
