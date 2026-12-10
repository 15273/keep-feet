import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { adminPool } from "../src/db/pool.js";
import { generateOtpCode, hashToken } from "../src/lib/crypto.js";
import { macrosFromFood, resolveQtyGrams, bmiFromKgCm } from "../src/services/nutrition-math.js";
import { computeNextRunAt } from "../src/services/tracking-reminders.js";

async function userByEmail(email: string) {
  const { rows } = await adminPool.query(
    `SELECT u.id, u.role, c.id AS client_id
     FROM users u
     LEFT JOIN clients c ON c.user_id = u.id AND c.deleted_at IS NULL
     WHERE u.email = $1`,
    [email],
  );
  return rows[0] as { id: string; role: string; client_id: string | null };
}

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

describe("nutrition math helpers", () => {
  it("scales per-100g macros by grams", () => {
    const m = macrosFromFood(
      {
        kcal_per_100g: 200,
        protein_per_100g: 20,
        carbs_per_100g: 10,
        fat_per_100g: 5,
        fiber_per_100g: 4,
        sugar_per_100g: 2,
        sodium_mg_per_100g: 100,
      },
      50,
    );
    expect(m.kcal).toBe(100);
    expect(m.protein).toBe(10);
    expect(m.fiber).toBe(2);
    expect(m.sodiumMg).toBe(50);
  });

  it("resolves servings grams", () => {
    const g = resolveQtyGrams(
      {
        kcal_per_100g: 100,
        servings: [{ name: "כוס", grams: 240 }],
        unit_grams: 1,
      },
      { servings: 2, servingName: "כוס" },
    );
    expect(g).toBe(480);
  });

  it("computes BMI", () => {
    expect(bmiFromKgCm(81, 180)).toBe(25);
    expect(bmiFromKgCm(80, null)).toBeNull();
  });

  it("computes next reminder run", () => {
    const from = new Date("2026-12-10T08:00:00Z");
    const next = computeNextRunAt({ cadence: "weekly", weekday: 0, hourLocal: 9, from });
    expect(next.getTime()).toBeGreaterThan(from.getTime());
  });
});

describe("nutrition + body tracking API", () => {
  let app: FastifyInstance;
  let clientToken: string;
  let coachToken: string;
  let clientId: string;
  let foodId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
    const client = await userByEmail("client@avivfit.local");
    clientId = client.client_id!;
    clientToken = await login(app, "client@avivfit.local");
    coachToken = await login(app, "coach@avivfit.local");

    const { rows } = await adminPool.query(
      `SELECT id FROM foods WHERE deleted_at IS NULL AND owner_type='central' ORDER BY name LIMIT 1`,
    );
    foodId = rows[0]?.id;
    expect(foodId).toBeTruthy();

    await adminPool.query(
      `UPDATE clients SET height_cm=178, target_kcal=2200, target_protein=160, target_carbs=220, target_fat=70
       WHERE id=$1`,
      [clientId],
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it("logs food with server-side nutrition math", async () => {
    const { rows: foods } = await adminPool.query(`SELECT * FROM foods WHERE id=$1`, [foodId]);
    const food = foods[0];
    const res = await app.inject({
      method: "POST",
      url: "/client/nutrition/log",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { foodId, qtyG: 150, mealName: "ביניים", source: "manual" },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      log: { kcal: number; protein: number; fiber: number; qty_g: number };
      totals: { kcal: number };
      remaining: { kcal: number };
    };
    const expectedKcal = Math.round(Number(food.kcal_per_100g) * 1.5 * 100) / 100;
    expect(Number(body.log.qty_g)).toBe(150);
    expect(Number(body.log.kcal)).toBeCloseTo(expectedKcal, 1);
    expect(body.remaining.kcal).toBeDefined();
  });

  it("edits and deletes food log updating totals", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/client/nutrition/log",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { foodId, qtyG: 100, source: "manual" },
    });
    const logId = (create.json() as { log: { id: string } }).log.id;

    const patch = await app.inject({
      method: "PATCH",
      url: `/client/nutrition/logs/${logId}`,
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { qtyG: 200 },
    });
    expect(patch.statusCode).toBe(200);
    const patched = patch.json() as { log: { qty_g: number; kcal: number } };
    expect(Number(patched.log.qty_g)).toBe(200);

    const del = await app.inject({
      method: "DELETE",
      url: `/client/nutrition/logs/${logId}`,
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(del.statusCode).toBe(200);
  });

  it("returns daily/weekly/monthly nutrition reports and csv", async () => {
    for (const period of ["day", "week", "month"] as const) {
      const res = await app.inject({
        method: "GET",
        url: `/client/nutrition/report?period=${period}`,
        headers: { authorization: `Bearer ${clientToken}` },
      });
      expect(res.statusCode).toBe(200);
      const { report } = res.json() as {
        report: {
          period: string;
          averages: { kcal: number };
          macroSplit: { proteinPct: number };
          calorieTrend: unknown[];
        };
      };
      expect(report.period).toBe(period);
      expect(report.macroSplit).toBeTruthy();
      expect(Array.isArray(report.calorieTrend)).toBe(true);
    }

    const csv = await app.inject({
      method: "GET",
      url: "/client/nutrition/report.csv?period=week",
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toMatch(/csv/);
    expect(csv.body).toContain("kcal");
  });

  it("weigh-in with body fat and progress BMI", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/client/measurements",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { mtype: "weight", value: 82.4, bodyFatPct: 18.5 },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { measurement: { body_fat_pct: string }; bmi: number };
    expect(Number(body.measurement.body_fat_pct)).toBeCloseTo(18.5, 1);
    expect(body.bmi).toBeGreaterThan(20);

    const girth = await app.inject({
      method: "POST",
      url: "/client/measurements",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { mtype: "girth", area: "מותן", value: 86.5 },
    });
    expect(girth.statusCode).toBe(200);

    const prog = await app.inject({
      method: "GET",
      url: "/client/progress",
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(prog.statusCode).toBe(200);
    const p = prog.json() as {
      bmi: number;
      deltas: { weightFromStart: number | null };
      water: unknown[];
      girthAreas: string[];
    };
    expect(p.bmi).toBeTruthy();
    expect(p.girthAreas.length).toBeGreaterThan(5);
    expect(Array.isArray(p.water)).toBe(true);
  });

  it("coach sees nutrition flags, client report, can log + set reminder", async () => {
    const flags = await app.inject({
      method: "GET",
      url: "/coach/nutrition/flags?days=7",
      headers: { authorization: `Bearer ${coachToken}` },
    });
    expect(flags.statusCode).toBe(200);
    expect(Array.isArray((flags.json() as { flags: unknown[] }).flags)).toBe(true);

    const report = await app.inject({
      method: "GET",
      url: `/coach/clients/${clientId}/nutrition/report?period=week`,
      headers: { authorization: `Bearer ${coachToken}` },
    });
    expect(report.statusCode).toBe(200);

    const measure = await app.inject({
      method: "POST",
      url: `/coach/clients/${clientId}/measurements`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { mtype: "weight", value: 81.9, bodyFatPct: 18.1 },
    });
    expect(measure.statusCode).toBe(200);

    const rem = await app.inject({
      method: "POST",
      url: `/coach/clients/${clientId}/reminders`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { kind: "weigh_in", cadence: "weekly", weekday: 0, hourLocal: 9 },
    });
    expect(rem.statusCode).toBe(200);
    expect((rem.json() as { reminder: { id: string } }).reminder.id).toBeTruthy();

    const height = await app.inject({
      method: "PATCH",
      url: `/coach/clients/${clientId}/height`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { heightCm: 179 },
    });
    expect(height.statusCode).toBe(200);
  });

  it("coach clients list includes nutrition summary widgets data", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/coach/clients",
      headers: { authorization: `Bearer ${coachToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      clients: Array<{ noNutritionLog?: boolean; farOffTarget?: boolean }>;
      nutritionSummary: { noLog: number; farOff: number };
    };
    expect(body.nutritionSummary).toBeTruthy();
    expect(typeof body.nutritionSummary.noLog).toBe("number");
  });
});
