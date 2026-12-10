import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "../src/app.js";
import { adminPool } from "../src/db/pool.js";
import { generateOtpCode, hashToken } from "../src/lib/crypto.js";

const here = dirname(fileURLToPath(import.meta.url));

async function login(app: FastifyInstance, email: string) {
  await adminPool.query(`DELETE FROM auth_otps WHERE email=$1`, [email]);
  const code = generateOtpCode();
  await adminPool.query(
    `INSERT INTO auth_otps (email, code_hash, expires_at, created_at)
     VALUES ($1,$2, now() + interval '10 minutes', now() - interval '5 minutes')`,
    [email, hashToken(code)],
  );
  const ver = await app.inject({
    method: "POST",
    url: "/auth/verify-otp",
    payload: { email, code },
  });
  expect(ver.statusCode).toBe(200);
  return (ver.json() as { token: string }).token;
}

describe("exercise + food library expansion", () => {
  let app: FastifyInstance;
  let coachToken: string;
  let clientToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
    coachToken = await login(app, "coach@avivfit.local");
    clientToken = await login(app, "client@avivfit.local");
  });

  afterAll(async () => {
    await app.close();
  });

  it("seeds ~300 OED exercises with Hebrew metadata", async () => {
    const { rows } = await adminPool.query(
      `SELECT COUNT(*)::int AS n,
              COUNT(*) FILTER (WHERE source='oed')::int AS oed,
              COUNT(*) FILTER (WHERE oed_id IS NOT NULL)::int AS with_oed_id
       FROM exercises WHERE deleted_at IS NULL AND active`,
    );
    expect(rows[0].n).toBeGreaterThanOrEqual(280);
    expect(rows[0].oed).toBeGreaterThanOrEqual(280);
    expect(rows[0].with_oed_id).toBeGreaterThanOrEqual(280);
  });

  it("serves optimized OED media from /media static", async () => {
    const { rows } = await adminPool.query(
      `SELECT oed_id FROM exercises WHERE oed_id IS NOT NULL LIMIT 1`,
    );
    const id = rows[0].oed_id as string;
    const res = await app.inject({ method: "GET", url: `/media/exercises/oed/${id}.webp` });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toMatch(/image\/webp/);
    expect(res.rawPayload.length).toBeGreaterThan(1000);
  });

  it("filters coach exercise picker by muscle and equipment", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/coach/exercises?muscle=%D7%97%D7%96%D7%94&equipment=%D7%9E%D7%95%D7%98&limit=50",
      headers: { authorization: `Bearer ${coachToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { exercises: Array<{ muscle_group: string; equipment: string }> };
    expect(body.exercises.length).toBeGreaterThan(0);
    for (const e of body.exercises) {
      expect(e.muscle_group).toBe("חזה");
      expect(e.equipment).toBe("מוט");
    }
  });

  it("imports Tzameret foods and supports Hebrew trigram/prefix search", async () => {
    const { rows } = await adminPool.query(
      `SELECT COUNT(*)::int AS n FROM foods WHERE deleted_at IS NULL AND source='tzameret'`,
    );
    expect(rows[0].n).toBeGreaterThan(1000);

    const res = await app.inject({
      method: "GET",
      url: "/client/foods?q=%D7%97%D7%9C%D7%91&limit=20",
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { foods: Array<{ name: string }> };
    expect(body.foods.length).toBeGreaterThan(0);
    expect(body.foods.some((f) => f.name.includes("חלב"))).toBe(true);
  });

  it("keeps OED catalog pointing at API media paths", () => {
    const catalog = JSON.parse(
      readFileSync(join(here, "../../../apps/web/public/exercises/oed/catalog.json"), "utf8"),
    ) as { matchedCount: number; byCode: Record<string, { src: string }> };
    expect(catalog.matchedCount).toBeGreaterThanOrEqual(280);
    const sample = Object.values(catalog.byCode)[0];
    expect(sample.src.startsWith("/media/exercises/oed/")).toBe(true);
  });
});
