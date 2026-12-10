import type { Page } from "@playwright/test";
import { waitForOtp } from "./mailpit.js";
import { API } from "./stack.js";

export const SEED = {
  client: "client@avivfit.local",
  coach: "coach@avivfit.local",
  admin: "admin@avivfit.local",
} as const;

/** Reuse tokens within a serial suite to avoid OTP rate limits in CI. */
const tokenCache = new Map<string, string>();

async function requestCode(email: string, afterMs: number): Promise<string> {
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
    return requestCode(email, afterMs);
  }
  if (!req.ok) throw new Error(`request-otp failed: ${req.status} ${JSON.stringify(reqJson)}`);
  if (reqJson.devCode) return reqJson.devCode;
  return waitForOtp(email, { afterMs, timeoutMs: 15_000 });
}

async function mintToken(email: string): Promise<string> {
  const cached = tokenCache.get(email);
  if (cached) {
    // Cheap validity check
    const me = await fetch(`${API}/auth/me`, { headers: { authorization: `Bearer ${cached}` } });
    if (me.ok) return cached;
    tokenCache.delete(email);
  }
  const afterMs = Date.now();
  const code = await requestCode(email, afterMs);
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
  tokenCache.set(email, token);
  return token;
}

/** API OTP + localStorage inject (reliable across serial tests). */
export async function loginWithOtp(page: Page, email: string) {
  const token = await mintToken(email);
  await page.goto("/");
  await page.evaluate((t) => {
    localStorage.setItem("avivfit_token", t);
    localStorage.removeItem("token");
  }, token);
  await page.reload();
  await page.locator("#nav button").first().waitFor({ state: "visible", timeout: 30_000 });
}
