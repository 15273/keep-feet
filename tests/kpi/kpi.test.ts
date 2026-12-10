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

  it("vendors OED WebP + Everkinetic fallback + media provider + muscle map", () => {
    const oedPath = resolve(root, "apps/web/public/exercises/oed/catalog.json");
    expect(existsSync(oedPath)).toBe(true);
    const oed = JSON.parse(readRepo("apps/web/public/exercises/oed/catalog.json"));
    expect(oed.license).toMatch(/CC-BY-4/);
    expect(oed.matchedCount).toBeGreaterThanOrEqual(280);
    expect(existsSync(resolve(root, "apps/web/public/exercises/oed/NOTICE.md"))).toBe(true);
    // Media is served from API static (/media), not the web JS bundle
    expect(existsSync(resolve(root, "apps/api/static/exercises/oed/barbell-bench-press.webp"))).toBe(true);
    expect(existsSync(resolve(root, "apps/api/static/exercises/oed/barbell-bench-press-still.webp"))).toBe(
      true,
    );
    const sample = Object.values(oed.byCode || {})[0] as { src?: string };
    expect(sample?.src || "").toMatch(/^\/media\/exercises\/oed\//);

    // Offline coach/demo hydrate: full library JSON (not the 47-seed prototype alone)
    const libPath = resolve(root, "apps/web/public/exercises/library.json");
    expect(existsSync(libPath)).toBe(true);
    const lib = JSON.parse(readRepo("apps/web/public/exercises/library.json"));
    expect((lib.exercises || []).length).toBeGreaterThanOrEqual(280);

    const catalogPath = resolve(root, "apps/web/public/exercises/everkinetic/catalog.json");
    expect(existsSync(catalogPath)).toBe(true);
    const catalog = JSON.parse(readRepo("apps/web/public/exercises/everkinetic/catalog.json"));
    expect(catalog.license).toMatch(/CC-BY-SA/);
    expect(catalog.matchedCount).toBeGreaterThanOrEqual(40);

    const provider = readRepo("apps/web/src/media/provider.ts");
    expect(provider).toMatch(/resolveExerciseMedia/);
    expect(provider).toMatch(/setExerciseMediaOverride/);
    expect(provider).toMatch(/loadOedCatalog|OedCatalog|oed/);
    expect(provider).toMatch(/override → OED → Everkinetic → CC0|OED → Everkinetic/);
    expect(provider).toMatch(/movekit/);

    const licenses = readRepo("docs/media-licenses.md");
    expect(licenses).toMatch(/Open Exercises Dataset/);
    expect(licenses).toMatch(/Laurent Wu/);
    expect(licenses).toMatch(/trainedAlgorithmicMedia/);
    expect(licenses).toMatch(/Everkinetic/);
    expect(licenses).toMatch(/ShareAlike applies only to these artwork files/);
    expect(licenses).toMatch(/react-body-highlighter/);

    const seed = JSON.parse(readRepo("apps/api/src/db/seed-data.json"));
    expect(seed.exercises.every((e: { primary_muscles?: string[] }) => Array.isArray(e.primary_muscles))).toBe(
      true,
    );
    expect(existsSync(resolve(root, "apps/api/migrations/004_exercise_muscles.sql"))).toBe(true);

    const proto = readRepo("apps/web/src/prototype.js");
    expect(proto).toMatch(/Open Exercises Dataset/);
    expect(proto).toMatch(/Everkinetic/);
    expect(proto).toMatch(/muscleBlock/);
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
