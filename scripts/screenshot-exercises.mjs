import { chromium } from '@playwright/test';
import { mkdirSync } from 'fs';

const out = '/opt/cursor/artifacts';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  locale: 'he-IL',
});
const page = await context.newPage();
page.setDefaultTimeout(20000);

await page.goto('http://127.0.0.1:4173/?demo=visual', { waitUntil: 'networkidle' });
await page.waitForSelector('#app', { timeout: 15000 });
await page.waitForTimeout(800);

const workTab = page.locator('[data-a="tab"][data-v="work"]').first();
if (await workTab.count()) await workTab.click();
await page.waitForTimeout(500);

const openBtn = page.locator('[data-a="open"]').first();
if (await openBtn.count()) {
  await openBtn.click();
  await page.waitForTimeout(700);
}

await page.screenshot({ path: `${out}/exercise_cards_375px.png`, fullPage: false });

const detail = page.locator('[data-a="exdetail"]').first();
await detail.click();
await page.waitForTimeout(1000);
await page.screenshot({ path: `${out}/exercise_detail_summary_375px.png`, fullPage: false });

const how = page.locator('[data-a="dtab"][data-v="how"]').first();
if (await how.count()) {
  await how.click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/exercise_detail_cues_muscle_375px.png`, fullPage: false });
}

const sum = page.locator('[data-a="dtab"][data-v="sum"]').first();
if (await sum.count()) {
  await sum.click();
  await page.waitForTimeout(400);
  const mmap = page.locator('.mmap').first();
  if (await mmap.count()) {
    await mmap.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/exercise_muscle_map_375px.png`, fullPage: false });
  }
}

await page.locator('[data-a="closedetail"]').first().click().catch(()=>{});
await page.waitForTimeout(300);
const home = page.locator('[data-a="tab"][data-v="home"]').first();
if (await home.count()) await home.click();
await page.waitForTimeout(500);
const credits = page.locator('[data-a="credits"]').first();
if (await credits.count()) {
  await credits.click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/credits_everkinetic_375px.png`, fullPage: false });
}

console.log('screenshots written to', out);
await browser.close();
