import type { Page } from "@playwright/test";
import { waitForOtp } from "./mailpit.js";
import { API } from "./stack.js";

export const SEED = {
  client: "client@avivfit.local",
  coach: "coach@avivfit.local",
  admin: "admin@avivfit.local",
} as const;

/** Request OTP via API then enter it in the PWA auth UI (or API verify + inject). */
export async function loginWithOtp(page: Page, email: string) {
  await page.goto("/");
  // Prefer UI if auth form is visible
  const emailInput = page.locator('input[type="email"], input[name="email"]').first();
  if (await emailInput.isVisible({ timeout: 5000 }).catch(() => false)) {
    await emailInput.fill(email);
    const sendBtn = page.getByRole("button", { name: /שלחו|קוד|OTP|send/i }).first();
    if (await sendBtn.isVisible().catch(() => false)) {
      await sendBtn.click();
    } else {
      await page.getByText(/שלחו לי קוד/i).click();
    }
    const code = await waitForOtp(email);
    const otpInput = page.locator('input[name="otp"], input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
    await otpInput.fill(code);
    const verify = page.getByRole("button", { name: /כניסה|אישור|verify|התחבר/i }).first();
    if (await verify.isVisible().catch(() => false)) await verify.click();
    else await otpInput.press("Enter");
    await page.waitForTimeout(1500);
    return;
  }

  // Fallback: API OTP + set token if UI chrome differs
  const req = await fetch(`${API}/auth/request-otp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!req.ok) throw new Error(`request-otp failed: ${req.status}`);
  const reqJson = (await req.json()) as { devCode?: string };
  const code = reqJson.devCode || (await waitForOtp(email));
  const ver = await fetch(`${API}/auth/verify-otp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  if (!ver.ok) throw new Error(`verify-otp failed: ${ver.status}`);
  const { token } = (await ver.json()) as { token: string };
  await page.addInitScript((t) => {
    localStorage.setItem("avivfit_token", t);
    localStorage.setItem("token", t);
  }, token);
  await page.goto("/");
}
