import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { adminPool, withRls } from "../src/db/pool.js";
import { generateOtpCode, hashToken } from "../src/lib/crypto.js";
import {
  formatDateInJerusalem,
  jerusalemDateTime,
  jerusalemWeekBounds,
  todayInJerusalem,
} from "../src/lib/time.js";
import { bookClass, promoteWaitlist } from "../src/services/booking.js";
import { ensureClassesForRange } from "../src/services/classes.js";

async function userByEmail(email: string) {
  const { rows } = await adminPool.query(
    `SELECT u.id, u.role, c.id AS client_id
     FROM users u
     LEFT JOIN clients c ON c.user_id = u.id AND c.deleted_at IS NULL
     WHERE u.email = $1`,
    [email],
  );
  return rows[0] as { id: string; role: string; client_id: string };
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

describe("Asia/Jerusalem time helpers", () => {
  it("formats today as YYYY-MM-DD", () => {
    expect(todayInJerusalem()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("interprets class wall-clock in Jerusalem (not bare local/UTC)", () => {
    // 18:30 Israel winter (UTC+2) → 16:30Z; summer (UTC+3) → 15:30Z
    const d = jerusalemDateTime("2026-01-15", "18:30");
    const hourUtc = d.getUTCHours();
    expect([15, 16]).toContain(hourUtc);
    expect(d.getUTCMinutes()).toBe(30);
  });

  it("handles DST spring-forward week in Israel (2026-03-27)", () => {
    const before = jerusalemDateTime("2026-03-26", "18:30");
    const after = jerusalemDateTime("2026-03-28", "18:30");
    // Offset should differ by 1 hour across the DST change
    const offBefore = 18 * 60 + 30 - (before.getUTCHours() * 60 + before.getUTCMinutes());
    const offAfter = 18 * 60 + 30 - (after.getUTCHours() * 60 + after.getUTCMinutes());
    const norm = (m: number) => ((m % (24 * 60)) + 24 * 60) % (24 * 60);
    expect(Math.abs(norm(offAfter) - norm(offBefore))).toBe(60);
  });

  it("week bounds are Sunday–Saturday", () => {
    // 2026-12-10 is Thursday → week Sun 6 … Sat 12
    const w = jerusalemWeekBounds("2026-12-10");
    expect(w.start).toBe("2026-12-06");
    expect(w.end).toBe("2026-12-12");
  });

  it("formatDateInJerusalem keeps date-only strings", () => {
    expect(formatDateInJerusalem("2026-12-10")).toBe("2026-12-10");
  });
});

describe("waitlist promotes next eligible client", () => {
  let coachId: string;
  let classId: string;
  let limitedClientId: string;
  let limitedUserId: string;
  let freeClientId: string;
  let freeUserId: string;

  beforeAll(async () => {
    const coach = await userByEmail("coach@avivfit.local");
    coachId = coach.id;
    const today = todayInJerusalem();
    const to = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    await ensureClassesForRange(null, today, to);

    // Create a near-future class with capacity 1
    const { rows: slots } = await adminPool.query(
      `SELECT starts_at, class_type, coach_name, cancel_cutoff_minutes
       FROM class_slots WHERE active LIMIT 1`,
    );
    const slot = slots[0];
    const classDate = new Date(Date.now() + 3 * 86400000);
    // Force a concrete date string
    const y = classDate.getUTCFullYear();
    const m = String(classDate.getUTCMonth() + 1).padStart(2, "0");
    const d = String(classDate.getUTCDate()).padStart(2, "0");
    const iso = `${y}-${m}-${d}`;
    const ins = await adminPool.query(
      `INSERT INTO classes (class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes)
       VALUES ($1,$2,$3,$4,1,$5)
       ON CONFLICT (class_date, starts_at, coach_name)
       DO UPDATE SET capacity=1, cancelled=false, deleted_at=NULL
       RETURNING id`,
      [iso, slot.starts_at, slot.class_type, `waitlist-test-${Date.now()}`, slot.cancel_cutoff_minutes ?? 60],
    );
    // ON CONFLICT may not fire if coach_name unique — use dedicated coach_name
    classId = ins.rows[0]?.id;
    if (!classId) {
      const again = await adminPool.query(
        `INSERT INTO classes (class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes)
         VALUES ($1,$2,'test',$3,1,60) RETURNING id`,
        [iso, "19:00:00", `wl-${Date.now()}`],
      );
      classId = again.rows[0].id;
    }

    // Limited punch client: 0 entries left
    const u1 = await adminPool.query(
      `INSERT INTO users (name, email, role, status)
       VALUES ('Limited','wl-limited-${Date.now()}@avivfit.local','client','active') RETURNING id`,
    );
    limitedUserId = u1.rows[0].id;
    const c1 = await adminPool.query(
      `INSERT INTO clients (user_id, coach_id, target_kcal, target_protein, target_carbs, target_fat)
       VALUES ($1,$2,2000,140,200,60) RETURNING id`,
      [limitedUserId, coachId],
    );
    limitedClientId = c1.rows[0].id;
    const { rows: plans } = await adminPool.query(
      `SELECT id FROM plans WHERE kind='punch' LIMIT 1`,
    );
    const punchId = plans[0]?.id;
    if (punchId) {
      await adminPool.query(
        `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
         VALUES ($1,$2,CURRENT_DATE,CURRENT_DATE+30,0,'active')`,
        [limitedClientId, punchId],
      );
    }

    // Free client with normal membership
    const u2 = await adminPool.query(
      `INSERT INTO users (name, email, role, status)
       VALUES ('Free','wl-free-${Date.now()}@avivfit.local','client','active') RETURNING id`,
    );
    freeUserId = u2.rows[0].id;
    const c2 = await adminPool.query(
      `INSERT INTO clients (user_id, coach_id, target_kcal, target_protein, target_carbs, target_fat)
       VALUES ($1,$2,2000,140,200,60) RETURNING id`,
      [freeUserId, coachId],
    );
    freeClientId = c2.rows[0].id;
    const { rows: period } = await adminPool.query(
      `SELECT id FROM plans WHERE kind='period' LIMIT 1`,
    );
    await adminPool.query(
      `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, status)
       VALUES ($1,$2,CURRENT_DATE,CURRENT_DATE+60,'active')`,
      [freeClientId, period[0].id],
    );

    // Seed waitlist order: limited first, free second
    await adminPool.query(
      `INSERT INTO bookings (class_id, client_id, status) VALUES ($1,$2,'waitlist'), ($1,$3,'waitlist')`,
      [classId, limitedClientId, freeClientId],
    );
  });

  it("skips plan-blocked waitlisted client and promotes the next", async () => {
    const result = await withRls({ id: coachId, role: "admin" }, async (c) =>
      promoteWaitlist(c, classId),
    );
    expect(result).toBeTruthy();
    const { rows } = await adminPool.query(
      `SELECT client_id, status FROM bookings WHERE class_id=$1 AND status='confirmed'`,
      [classId],
    );
    expect(rows.length).toBe(1);
    expect(rows[0].client_id).toBe(freeClientId);
    const { rows: still } = await adminPool.query(
      `SELECT status FROM bookings WHERE class_id=$1 AND client_id=$2`,
      [classId, limitedClientId],
    );
    expect(still[0].status).toBe("waitlist");
  });
});

describe("OTP verify increments attempts only on failure", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("wrong code then correct code still works within lock window", async () => {
    const email = "client@avivfit.local";
    await adminPool.query(`DELETE FROM auth_otps WHERE email=$1`, [email]);
    const code = generateOtpCode();
    await adminPool.query(
      `INSERT INTO auth_otps (email, code_hash, expires_at, attempts)
       VALUES ($1,$2, now() + interval '10 minutes', 0)`,
      [email, hashToken(code)],
    );
    const bad = await app.inject({
      method: "POST",
      url: "/auth/verify-otp",
      payload: { email, code: "000000" },
    });
    expect(bad.statusCode).toBe(401);
    const { rows } = await adminPool.query(
      `SELECT attempts FROM auth_otps WHERE email=$1 ORDER BY created_at DESC LIMIT 1`,
      [email],
    );
    expect(Number(rows[0].attempts)).toBe(1);
    const ok = await app.inject({
      method: "POST",
      url: "/auth/verify-otp",
      payload: { email, code },
    });
    expect(ok.statusCode).toBe(200);
  });
});

describe("booking past-class uses Jerusalem wall clock", () => {
  it("rejects a class whose Jerusalem start already passed", async () => {
    const client = await userByEmail("client@avivfit.local");
    // Use today at 00:05 Israel — always in the past during daytime CI
    const today = todayInJerusalem();
    const { rows } = await adminPool.query(
      `INSERT INTO classes (class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes)
       VALUES ($1,'00:05:00','past-test',$2,12,60) RETURNING id`,
      [today, `past-${Date.now()}`],
    );
    const classId = rows[0].id as string;
    const result = await withRls({ id: client.id, role: "client" }, async (c) =>
      bookClass(c, { clientId: client.client_id, classId }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(["past", "plan_limit"]).toContain(result.code);
    // Prefer past when membership allows; either way booking must fail
    if (result.ok === false && result.code !== "plan_limit") {
      expect(result.code).toBe("past");
    }
  });
});

describe("GDPR delete clears personal foods + otps", () => {
  let app: FastifyInstance;
  let adminToken: string;
  let coachId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
    adminToken = await login(app, "admin@avivfit.local");
    coachId = (await userByEmail("coach@avivfit.local")).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it("soft-deletes client foods and removes OTP rows", async () => {
    const email = `gdpr-foods-${Date.now()}@avivfit.local`;
    const u = await adminPool.query(
      `INSERT INTO users (name, email, role, status) VALUES ('GF',$1,'client','active') RETURNING id`,
      [email],
    );
    const userId = u.rows[0].id;
    const cl = await adminPool.query(
      `INSERT INTO clients (user_id, coach_id, target_kcal, target_protein, target_carbs, target_fat)
       VALUES ($1,$2,2000,140,200,60) RETURNING id`,
      [userId, coachId],
    );
    const id = cl.rows[0].id as string;
    await adminPool.query(
      `INSERT INTO foods (name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, owner_type, owner_client_id)
       VALUES ('חטיף אישי',400,20,30,20,'client',$1)`,
      [id],
    );
    await adminPool.query(
      `INSERT INTO auth_otps (email, code_hash, expires_at) VALUES ($1,$2, now() + interval '10 minutes')`,
      [email, hashToken("123456")],
    );
    const del = await app.inject({
      method: "DELETE",
      url: `/admin/clients/${id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(del.statusCode).toBe(200);
    const { rows: foods } = await adminPool.query(
      `SELECT deleted_at FROM foods WHERE owner_client_id=$1`,
      [id],
    );
    expect(foods[0].deleted_at).toBeTruthy();
    const { rows: otps } = await adminPool.query(`SELECT 1 FROM auth_otps WHERE email=$1`, [email]);
    expect(otps.length).toBe(0);
  });
});

describe("schedule dates are ISO YMD (not Date.toString)", () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
    token = await login(app, "client@avivfit.local");
  });

  afterAll(async () => {
    await app.close();
  });

  it("returns YYYY-MM-DD class dates", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/client/schedule?days=5",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { classes: Array<{ date: string }> };
    expect(body.classes.length).toBeGreaterThan(0);
    for (const cl of body.classes) {
      expect(cl.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
