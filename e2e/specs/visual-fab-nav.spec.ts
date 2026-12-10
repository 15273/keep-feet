import { test, expect, type Page } from "@playwright/test";
import { createServer, type Server } from "http";
import { readFileSync } from "fs";
import { join } from "path";
import { loginWithOtp, SEED } from "../helpers/auth.js";
import { requireStack } from "../helpers/stack.js";

const VIEW = { width: 375, height: 812 };

function overlaps(a: DOMRect, b: DOMRect) {
  return !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right);
}

async function chromeBoxes(page: Page) {
  const fab = page.locator("#fab");
  const nav = page.locator("#nav");
  const fabVisible = (await fab.isVisible().catch(() => false)) && !(await fab.getAttribute("hidden"));
  const fabBox = fabVisible ? await fab.boundingBox() : null;
  const navBox = await nav.boundingBox();
  return { fabBox, navBox, fabVisible };
}

/** Content cards/items in #main must not intersect FAB or bottom nav at rest (scrolled to end). */
async function assertNoChromeOverlap(page: Page, label: string) {
  await page.locator("#main").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(120);
  const { fabBox, navBox, fabVisible } = await chromeBoxes(page);
  expect(navBox, `${label}: nav missing`).toBeTruthy();

  const cards = page.locator("#main .card, #main .item, #main .nm4, #main > p");
  const n = await cards.count();
  const toRect = (box: { x: number; y: number; width: number; height: number }) =>
    ({
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      top: box.y,
      right: box.x + box.width,
      bottom: box.y + box.height,
      left: box.x,
      toJSON() {
        return this;
      },
    }) as DOMRect;
  for (let i = 0; i < n; i++) {
    const card = cards.nth(i);
    if (!(await card.isVisible().catch(() => false))) continue;
    const box = await card.boundingBox();
    if (!box) continue;
    // Ignore content fully scrolled off-screen above the viewport
    if (box.y + box.height <= 0) continue;
    const rect = toRect(box);
    if (fabVisible && fabBox) {
      expect.soft(overlaps(rect, toRect(fabBox)), `${label}: content overlaps FAB (#${i})`).toBe(false);
    }
    if (navBox) {
      expect.soft(overlaps(rect, toRect(navBox)), `${label}: content overlaps nav (#${i})`).toBe(false);
    }
  }
}

async function openTab(page: Page, v: string) {
  const tab = page.locator(`#nav [data-a="tab"][data-v="${v}"]`).first();
  await expect(tab).toBeVisible();
  await tab.click();
  await page.waitForTimeout(80);
}

test.describe("visual QA @375 — static prototype (FAB/nav)", () => {
  let server: Server;
  let baseURL: string;

  test.beforeAll(async () => {
    const file = join(process.cwd(), "docs/prototype.html");
    const html = readFileSync(file);
    server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no listen port");
    baseURL = `http://127.0.0.1:${addr.port}/`;
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEW);
    await page.goto(baseURL, { waitUntil: "domcontentloaded" });
    await page.locator("#main .card").first().waitFor({ state: "visible", timeout: 15_000 });
  });

  test("client home: macros bidi, single logo, no FAB/nav overlap", async ({ page }) => {
    // Mark health done so membership is near the bottom (QA case).
    await page.evaluate(() => {
      const A = (window as unknown as { __AVIVFIT__?: { S: { health: { done: boolean } }; render: (k?: boolean) => void } })
        .__AVIVFIT__;
      if (A) {
        A.S.health.done = true;
        A.render(true);
      }
    });
    await page.waitForTimeout(100);

    const cal = page.locator("section.card").filter({ hasText: "קלוריות להיום" });
    await expect(cal).toContainText("גר׳");
    await expect(cal).not.toContainText(/\/\s*\d+g|g\s*\//);

    const logos = page.locator("header.top .logo img, .top .logo img, .hero img[alt='AVIVFIT']");
    await expect(logos).toHaveCount(1);
    await expect(page.locator(".hero img[alt='AVIVFIT']")).toHaveCount(0);

    for (const tab of ["home", "nut", "prog"] as const) {
      await openTab(page, tab);
      await assertNoChromeOverlap(page, `client/${tab}`);
    }
  });

  test("coach main screens: no nav overlap at 375", async ({ page }) => {
    await page.locator('[data-a="role"][data-v="coach"]').click();
    await page.locator("#nav [data-a='tab'][data-v='clients']").waitFor({ state: "visible" });
    for (const tab of ["clients", "notifs", "train", "cls", "biz"] as const) {
      await openTab(page, tab);
      await assertNoChromeOverlap(page, `coach/${tab}`);
    }
  });
});

test.describe("visual QA @375 — live PWA (when stack up)", () => {
  let stackUp = false;

  test.beforeAll(async () => {
    stackUp = await requireStack();
    if (!stackUp) console.warn("[visual-fab-nav] stack down — live checks skipped");
  });

  test.beforeEach(async ({ page }) => {
    test.skip(!stackUp, "Local stack (api+web) not running");
    await page.setViewportSize(VIEW);
  });

  test("client + coach live screens clear FAB/nav", async ({ page }) => {
    await loginWithOtp(page, SEED.client);
    await expect(page.locator("#nav")).toBeVisible();
    for (const tab of ["home", "sched", "work", "nut", "prog"] as const) {
      await openTab(page, tab);
      await assertNoChromeOverlap(page, `live-client/${tab}`);
    }

    await loginWithOtp(page, SEED.coach);
    for (const tab of ["clients", "notifs", "train", "cls", "biz"] as const) {
      await openTab(page, tab);
      await assertNoChromeOverlap(page, `live-coach/${tab}`);
    }

    // Admin uses coach shell with elevated API role; role switch covers the chrome.
    await loginWithOtp(page, SEED.admin);
    await openTab(page, "clients");
    await assertNoChromeOverlap(page, "live-admin/clients");
  });
});
