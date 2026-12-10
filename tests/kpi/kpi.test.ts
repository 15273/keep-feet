import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BOOKING_FLOW,
  INVITE_HOME_FLOW,
  WEEKLY_SUMMARY_ZERO_TYPING,
} from "./flows.js";

const root = resolve(import.meta.dirname, "../..");

function readRepo(rel: string): string {
  const p = resolve(root, rel);
  expect(existsSync(p), `missing ${rel}`).toBe(true);
  return readFileSync(p, "utf8");
}

describe("KPI: booking ≤3 taps", () => {
  it("documents flow under the tap budget", () => {
    expect(BOOKING_FLOW.tapsFromScheduleDaySelected).toBeLessThanOrEqual(BOOKING_FLOW.maxTaps);
    expect(BOOKING_FLOW.maxTaps).toBe(3);
  });

  it("schedule UI exposes a one-control book button (הרשמה / data-a=book)", () => {
    for (const file of BOOKING_FLOW.scheduleSourceFiles) {
      const src = readRepo(file);
      expect(src.includes('data-a="book"') || src.includes("data-a='book'"), file).toBe(true);
      expect(src.includes(BOOKING_FLOW.bookButtonLabel), `${file} label`).toBe(true);
    }
  });
});

describe("KPI: invite → home ≤3 minutes (≤6 discrete actions)", () => {
  it("step checklist stays within 6 user actions", () => {
    expect(INVITE_HOME_FLOW.actions.length).toBeLessThanOrEqual(INVITE_HOME_FLOW.maxDiscreteActions);
    expect(INVITE_HOME_FLOW.actions.length).toBeGreaterThan(0);
  });

  it("invite complete path exists in API + web", () => {
    const invites = readRepo("apps/api/src/routes/invites.ts");
    expect(invites).toMatch(/complete|consentMedical|consentTerms|signatureData/);
    const web = readRepo("apps/web/src/main.ts");
    expect(web).toMatch(/invite|health|OTP|request-otp|verify/i);
  });
});

describe("KPI: licensed media + load budget signals", () => {
  it("ships SVG exercise media + credits + external logo (no inline base64 logo)", () => {
    const proto = readRepo("apps/web/src/prototype.js");
    expect(proto).toMatch(/seedExerciseMedia/);
    expect(proto).toMatch(/data-a="credits"/);
    expect(proto).not.toMatch(/LOGO_SRC='data:image\/png;base64,/);
    expect(proto).toMatch(/LOGO_SRC='\/icons\/logo\.svg'/);
    expect(existsSync(resolve(root, "apps/web/public/exercises/bench-start.svg"))).toBe(true);
    expect(existsSync(resolve(root, "docs/media-licenses.md"))).toBe(true);
  });
});

describe("KPI: weekly summary zero typing", () => {
  it("generate + send-all endpoints exist in route file", () => {
    const routes = readRepo(WEEKLY_SUMMARY_ZERO_TYPING.apiRouteFile);
    expect(routes).toContain(WEEKLY_SUMMARY_ZERO_TYPING.generateRoute);
    expect(routes).toContain(WEEKLY_SUMMARY_ZERO_TYPING.sendAllRoute);
    expect(routes).toMatch(/post\s*\(\s*["']\/coach\/weekly-summaries\/generate/i);
    expect(routes).toMatch(/post\s*\(\s*["']\/coach\/weekly-summaries\/send-all/i);
  });

  it("UI hooks genSummaries / sendSummaries exist", () => {
    const web = readRepo(WEEKLY_SUMMARY_ZERO_TYPING.webHookFile);
    for (const m of WEEKLY_SUMMARY_ZERO_TYPING.webHookMarkers) {
      expect(web.includes(m), m).toBe(true);
    }
    const proto = readRepo("apps/web/src/prototype.js");
    expect(proto).toMatch(/sumgen|bcsendall|bcall/);
  });
});
