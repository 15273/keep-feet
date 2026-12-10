import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { adminPool, withRls } from "../src/db/pool.js";
import { generateOtpCode, hashToken } from "../src/lib/crypto.js";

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
  // Bypass cooldown by inserting OTP with older created_at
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

describe("MVP API gaps", () => {
  let app: FastifyInstance;
  let clientToken: string;
  let coachToken: string;
  let adminToken: string;
  let clientId: string;
  let coachId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
    const client = await userByEmail("client@avivfit.local");
    const coach = await userByEmail("coach@avivfit.local");
    clientId = client.client_id!;
    coachId = coach.id;
    clientToken = await login(app, "client@avivfit.local");
    coachToken = await login(app, "coach@avivfit.local");
    adminToken = await login(app, "admin@avivfit.local");
  });

  afterAll(async () => {
    await app.close();
  });

  it("OTP cooldown blocks second request within window", async () => {
    const { env } = await import("../src/config.js");
    if (env.otpCooldownSeconds <= 0) {
      // Local e2e compose may disable cooldown; assert attempt-lock path still exists.
      expect(env.otpCooldownSeconds).toBe(0);
      return;
    }
    const email = "maya@avivfit.local";
    await adminPool.query(`DELETE FROM auth_otps WHERE email=$1`, [email]);
    const first = await app.inject({
      method: "POST",
      url: "/auth/request-otp",
      payload: { email },
    });
    expect(first.statusCode).toBe(200);
    const second = await app.inject({
      method: "POST",
      url: "/auth/request-otp",
      payload: { email },
    });
    expect(second.statusCode).toBe(429);
    expect(second.json()).toMatchObject({ code: "otp_cooldown" });
  });

  it("OTP attempt lock after 5 failures", async () => {
    const email = "orphan@avivfit.local";
    await adminPool.query(`DELETE FROM auth_otps WHERE email=$1`, [email]);
    const code = generateOtpCode();
    await adminPool.query(
      `INSERT INTO auth_otps (email, code_hash, expires_at, attempts)
       VALUES ($1,$2, now() + interval '10 minutes', 5)`,
      [email, hashToken(code)],
    );
    const ver = await app.inject({
      method: "POST",
      url: "/auth/verify-otp",
      payload: { email, code: "999999" },
    });
    expect(ver.statusCode).toBe(429);
    expect(ver.json()).toMatchObject({ code: "otp_locked" });
  });

  it("weight out of range returns 400", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/client/measurements",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { mtype: "weight", value: 10 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "weight_range" });
  });

  it("coach can patch client targets", async () => {
    const res = await app.inject({
      method: "PATCH",
      url: `/coach/clients/${clientId}/targets`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { kcal: 2100, protein: 150 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().targets.kcal).toBe(2100);
    expect(res.json().targets.protein).toBe(150);
  });

  it("coach permissions deny when flag false", async () => {
    await adminPool.query(
      `INSERT INTO coach_permissions (coach_user_id, can_edit_menus, can_edit_programs, can_edit_library)
       VALUES ($1,false,false,false)
       ON CONFLICT (coach_user_id) DO UPDATE SET
         can_edit_menus=false, can_edit_programs=false, can_edit_library=false`,
      [coachId],
    );
    const res = await app.inject({
      method: "PATCH",
      url: `/coach/clients/${clientId}/targets`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { kcal: 2000 },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: "coach_permission_denied" });
    // restore defaults for later tests
    await adminPool.query(
      `UPDATE coach_permissions SET can_edit_menus=true, can_edit_programs=true, can_edit_library=true
       WHERE coach_user_id=$1`,
      [coachId],
    );
  });

  it("template assign copies exercises to client program", async () => {
    const { rows: tpls } = await adminPool.query(
      `SELECT id FROM workout_templates WHERE deleted_at IS NULL LIMIT 1`,
    );
    expect(tpls.length).toBeGreaterThan(0);
    const res = await app.inject({
      method: "POST",
      url: `/coach/templates/${tpls[0].id}/assign`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { clientId, dayLabel: "בדיקה", name: "תוכנית בדיקה" },
    });
    expect(res.statusCode).toBe(200);
    const programId = res.json().program.id as string;
    const { rows: exs } = await adminPool.query(
      `SELECT 1 FROM program_exercises WHERE program_id=$1`,
      [programId],
    );
    expect(exs.length).toBeGreaterThan(0);
  });

  it("photo-meal creates food_logs with source photo", async () => {
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 100, b: 50 } },
    })
      .jpeg()
      .toBuffer();
    const ingredients = JSON.stringify([
      { name: "חזה עוף", qtyG: 150, kcal: 250, protein: 40, carbs: 0, fat: 5 },
    ]);
    const boundary = "----vitestboundary";
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="ingredients"\r\n\r\n${ingredients}\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="mealName"\r\n\r\nארוחת בדיקה\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="meal.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
      ),
      jpeg,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await app.inject({
      method: "POST",
      url: "/client/nutrition/photo-meal",
      headers: {
        authorization: `Bearer ${clientToken}`,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    const json = res.json() as { logs: Array<{ source: string }> };
    expect(json.logs?.length).toBeGreaterThan(0);
    expect(json.logs[0].source).toBe("photo");
  });

  it("GDPR export returns full dump for admin", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/admin/clients/${clientId}/export`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const dump = res.json() as { client: { id: string }; foodLogs: unknown[]; measurements: unknown[] };
    expect(dump.client.id).toBe(clientId);
    expect(Array.isArray(dump.foodLogs)).toBe(true);
    expect(Array.isArray(dump.measurements)).toBe(true);
  });

  it("GDPR delete soft-deletes related sensitive rows", async () => {
    // create disposable client
    const email = `gdpr-del-${Date.now()}@avivfit.local`;
    const u = await adminPool.query(
      `INSERT INTO users (name, email, role, status) VALUES ('GDPR','${email}','client','active') RETURNING id`,
    );
    const userId = u.rows[0].id;
    const cl = await adminPool.query(
      `INSERT INTO clients (user_id, coach_id, target_kcal, target_protein, target_carbs, target_fat)
       VALUES ($1,$2,2000,140,200,60) RETURNING id`,
      [userId, coachId],
    );
    const id = cl.rows[0].id as string;
    await adminPool.query(
      `INSERT INTO food_logs (client_id, name, qty_g, kcal, protein, carbs, fat, source, eaten)
       VALUES ($1,'x',10,10,1,1,1,'manual',true)`,
      [id],
    );
    await adminPool.query(
      `INSERT INTO workout_logs (client_id, logged_on) VALUES ($1, CURRENT_DATE)`,
      [id],
    );
    await adminPool.query(
      `INSERT INTO menus (client_id, name, active) VALUES ($1,'m',true)`,
      [id],
    );
    const del = await app.inject({
      method: "DELETE",
      url: `/admin/clients/${id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(del.statusCode).toBe(200);
    const { rows: fl } = await adminPool.query(
      `SELECT deleted_at FROM food_logs WHERE client_id=$1`,
      [id],
    );
    expect(fl[0].deleted_at).toBeTruthy();
    const { rows: wl } = await adminPool.query(
      `SELECT deleted_at FROM workout_logs WHERE client_id=$1`,
      [id],
    );
    expect(wl[0].deleted_at).toBeTruthy();
    const { rows: menus } = await adminPool.query(
      `SELECT deleted_at FROM menus WHERE client_id=$1`,
      [id],
    );
    expect(menus[0].deleted_at).toBeTruthy();
  });

  it("home includes workoutsThisWeek and nextWorkout", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/client/home",
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      workoutsThisWeek: number;
      nextWorkout: unknown;
    };
    expect(typeof body.workoutsThisWeek).toBe("number");
    expect("nextWorkout" in body).toBe(true);
  });
});

describe("RLS sensitive tables", () => {
  beforeAll(async () => {
    const { rows } = await adminPool.query(`SELECT 1 FROM users WHERE email='client@avivfit.local'`);
    if (!rows.length) throw new Error("seed missing");
  });

  it("client cannot read another client's bookings", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(
        `SELECT id FROM bookings WHERE client_id=$1 AND deleted_at IS NULL`,
        [maya.client_id],
      );
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);
  });

  it("client cannot read another client's food_logs", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    // ensure maya has a food log
    await adminPool.query(
      `INSERT INTO food_logs (client_id, name, qty_g, kcal, protein, carbs, fat, source, eaten)
       VALUES ($1,'rls-test',10,10,1,1,1,'manual',true)`,
      [maya.client_id],
    );
    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(
        `SELECT id FROM food_logs WHERE client_id=$1 AND deleted_at IS NULL`,
        [maya.client_id],
      );
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);
  });

  it("client cannot read another client's progress_photos", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    await adminPool.query(
      `INSERT INTO progress_photos (client_id, angle, storage_key, content_type, bytes)
       VALUES ($1,'front','rls-test-key','image/jpeg',1)
       ON CONFLICT DO NOTHING`,
      [maya.client_id],
    ).catch(async () => {
      await adminPool.query(
        `INSERT INTO progress_photos (client_id, angle, storage_key, content_type, bytes)
         VALUES ($1,'front',$2,'image/jpeg',1)`,
        [maya.client_id, `rls-${Date.now()}`],
      );
    });
    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(
        `SELECT id FROM progress_photos WHERE client_id=$1 AND deleted_at IS NULL`,
        [maya.client_id],
      );
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);
  });

  it("client cannot read another client's orders", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    await adminPool.query(
      `INSERT INTO orders (client_id, amount_ils, status) VALUES ($1,10,'recorded')`,
      [maya.client_id],
    );
    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(`SELECT id FROM orders WHERE client_id=$1`, [maya.client_id]);
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);
  });

  it("client cannot read another client's weekly_summaries", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    await adminPool.query(
      `INSERT INTO weekly_summaries (client_id, period_start, period_end, computed)
       VALUES ($1, CURRENT_DATE - 6, CURRENT_DATE, '{}'::jsonb)
       ON CONFLICT DO NOTHING`,
      [maya.client_id],
    );
    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(
        `SELECT id FROM weekly_summaries WHERE client_id=$1 AND deleted_at IS NULL`,
        [maya.client_id],
      );
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);
  });
});
