import type { Page } from "@playwright/test";
import { waitForOtp } from "./mailpit.js";
import { API } from "./stack.js";

export const SEED = {
  client: "client@avivfit.local",
  coach: "coach@avivfit.local",
  admin: "admin@avivfit.local",
} as const;

/**
 * Prefer API OTP + localStorage inject for reliability across serial tests
 * (avoids Mailpit race / OTP cooldown / consumed codes). Falls back to UI.
 */
export async function loginWithOtp(page: Page, email: string) {
  const afterMs = Date.now();
  async function requestCode(): Promise<string> {
    const req = await fetch(`${API}/auth/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const reqJson = (await req.json()) as {
      ok?: boolean;
      devCode?: string;
      error?: string;
      code?: string;
      retryAfterSeconds?: number;
    };
    if (req.status === 429) {
      const waitSec = Math.max(1, Number(reqJson.retryAfterSeconds) || 1);
      await new Promise((r) => setTimeout(r, waitSec * 1000 + 200));
      return requestCode();
    }
    if (!req.ok) throw new Error(`request-otp failed: ${req.status} ${JSON.stringify(reqJson)}`);
    if (reqJson.devCode) return reqJson.devCode;
    return waitForOtp(email, { afterMs, timeoutMs: 15_000 });
  }
  const code = await requestCode();

  const ver = await fetch(`${API}/auth/verify-otp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  if (!ver.ok) {
    const body = await ver.text();
    throw new Error(`verify-otp failed: ${ver.status} ${body}`);
  }
  const { token } = (await ver.json()) as { token: string };

  await page.addInitScript((t) => {
    localStorage.setItem("avivfit_token", t);
    localStorage.setItem("token", t);
  }, token);
  await page.goto("/");
  // Wait for app shell (auth overlay hidden / nav present)
  await page.locator("#nav button, #main, .nav").first().waitFor({ state: "visible", timeout: 25_000 });
}
