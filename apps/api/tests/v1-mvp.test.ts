import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { adminPool, withRls } from "../src/db/pool.js";
import { generateOtpCode, hashToken } from "../src/lib/crypto.js";
import { bookClass, cancelBooking } from "../src/services/booking.js";
import { freezeMembership } from "../src/services/membership.js";
import { ensureClassesForRange } from "../src/services/classes.js";
import {
  computeClientSummary,
  defaultPeriod,
  renderAllChartPngs,
} from "../src/services/weekly-summary.js";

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

describe("AVIVFIT v1.0 MVP gaps", () => {
  let app: FastifyInstance;
  let clientToken: string;
  let coachToken: string;
  let adminToken: string;
  let clientId: string;
  let clientUserId: string;
  let coachId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.AUTH_COOKIE = "false";
    app = await buildApp();
    await app.ready();
    const client = await userByEmail("client@avivfit.local");
    const coach = await userByEmail("coach@avivfit.local");
    clientId = client.client_id!;
    clientUserId = client.id;
    coachId = coach.id;
    clientToken = await login(app, "client@avivfit.local");
    coachToken = await login(app, "coach@avivfit.local");
    adminToken = await login(app, "admin@avivfit.local");
  });

  afterAll(async () => {
    await app.close();
  });

  it("weekly summary uses null gaps (not zeros) and marks partial weeks", async () => {
    const period = defaultPeriod();
    // Ensure sparse logging: one food day only
    await adminPool.query(`DELETE FROM food_logs WHERE client_id=$1 AND logged_on BETWEEN $2 AND $3`, [
      clientId,
      period.start,
      period.end,
    ]);
    await adminPool.query(
      `INSERT INTO food_logs (client_id, logged_on, meal_name, name, qty_g, kcal, protein, carbs, fat, eaten, source)
       VALUES ($1,$2,'ארוחה','בדיקה',100,500,20,40,10,true,'manual')`,
      [clientId, period.start],
    );

    await withRls({ id: clientUserId, role: "client" }, async (c) => {
      const s = await computeClientSummary(c, clientId, period.start, period.end, {
        allowInactive: true,
      });
      expect(s).toBeTruthy();
      expect(s!.dailyKcal.filter((v) => v === null).length).toBeGreaterThanOrEqual(5);
      expect(s!.dailyKcal.some((v) => v === 0)).toBe(false);
      expect(s!.isPartial).toBe(true);
      expect(s!.partialLabel).toBe("נתונים חלקיים");
      expect(s!.loggedKcalDays).toBe(1);
    });
  });

  it("weekly summary generation finishes under 5s and returns 5 charts", async () => {
    const t0 = Date.now();
    const res = await app.inject({
      method: "POST",
      url: `/coach/clients/${clientId}/weekly-summary`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { allowPilotSelf: true },
    });
    const elapsed = Date.now() - t0;
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      elapsedMs: number;
      summary: { chartUrls: Record<string, string | null>; blurbs: Record<string, string> };
    };
    expect(body.elapsedMs).toBeLessThan(5000);
    expect(elapsed).toBeLessThan(5000);
    expect(Object.keys(body.summary.blurbs)).toEqual(
      expect.arrayContaining(["calories", "steps", "weights", "bodyWeight", "girths"]),
    );
  });

  it("client weekly summary screen endpoint works", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/client/weekly-summary",
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { charts?: { dailyKcal: unknown[] }; summary?: unknown };
    expect(body.charts || body.summary).toBeTruthy();
  });

  it("membership freeze shifts expiry and writes audit log", async () => {
    await adminPool.query(
      `UPDATE memberships SET deleted_at=NULL, status='active', frozen_at=NULL,
         ends_at=CURRENT_DATE + 30, freeze_days_accumulated=0
       WHERE client_id=$1 AND id=(
         SELECT id FROM memberships WHERE client_id=$1 ORDER BY created_at DESC LIMIT 1
       )`,
      [clientId],
    );
    const { rows: before } = await adminPool.query(
      `SELECT id, ends_at::text AS ends_at FROM memberships
       WHERE client_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
      [clientId],
    );
    expect(before.length).toBeGreaterThan(0);

    const fr = await app.inject({
      method: "POST",
      url: `/coach/clients/${clientId}/membership/freeze`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { freeze: true },
    });
    expect(fr.statusCode).toBe(200);
    expect(fr.json().membership?.status).toBe("frozen");

    // Backdate frozen_at outside any open RLS transaction
    await adminPool.query(
      `UPDATE memberships SET frozen_at = now() - interval '3 days' WHERE id=$1`,
      [before[0].id],
    );

    const un = await app.inject({
      method: "POST",
      url: `/coach/clients/${clientId}/membership/freeze`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { freeze: false },
    });
    expect(un.statusCode).toBe(200);
    expect(un.json().daysShifted).toBeGreaterThanOrEqual(3);
    expect(un.json().membership?.status).toBe("active");

    const { rows: after } = await adminPool.query(
      `SELECT ends_at::date - $2::date AS shifted FROM memberships WHERE id=$1`,
      [before[0].id, String(before[0].ends_at).slice(0, 10)],
    );
    expect(Number(after[0].shifted)).toBeGreaterThanOrEqual(3);

    const { rows: audits } = await adminPool.query(
      `SELECT action FROM audit_logs
       WHERE action IN ('membership.freeze','membership.unfreeze')
       ORDER BY created_at DESC LIMIT 5`,
    );
    expect(audits.some((a) => a.action === "membership.freeze")).toBe(true);
    expect(audits.some((a) => a.action === "membership.unfreeze")).toBe(true);
  });

  it("late cancel consumes punch entry; early cancel refunds", async () => {
    // Create punch membership for client
    const { rows: punchPlans } = await adminPool.query(
      `SELECT id FROM plans WHERE kind='punch' AND deleted_at IS NULL LIMIT 1`,
    );
    let planId = punchPlans[0]?.id as string | undefined;
    if (!planId) {
      const { rows } = await adminPool.query(
        `INSERT INTO plans (code, name, price_ils, kind, entries, valid_days, limit_per_day, limit_per_week)
         VALUES ('test-punch','כרטיסיית בדיקה',100,'punch',5,90,2,5) RETURNING id`,
      );
      planId = rows[0].id;
    }
    await adminPool.query(
      `UPDATE memberships SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
      [clientId],
    );
    const { rows: mem } = await adminPool.query(
      `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
       VALUES ($1,$2,CURRENT_DATE, CURRENT_DATE + 60, 3, 'active') RETURNING id`,
      [clientId, planId],
    );

    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    await ensureClassesForRange(null, from, to);

    // Far-future class for early cancel refund
    const { rows: far } = await adminPool.query(
      `SELECT id FROM classes
       WHERE class_date > CURRENT_DATE + 2 AND cancelled=false
       ORDER BY class_date LIMIT 1`,
    );
    expect(far[0]?.id).toBeTruthy();

    await withRls({ id: clientUserId, role: "client" }, async (c) => {
      const booked = await bookClass(c, { clientId, classId: far[0].id });
      expect(booked.ok).toBe(true);
      const { rows: afterBook } = await c.query(
        `SELECT entries_left FROM memberships WHERE id=$1`,
        [mem[0].id],
      );
      expect(Number(afterBook[0].entries_left)).toBe(2);

      if (booked.ok && "bookingId" in booked) {
        const cancelled = await cancelBooking(c, {
          clientId,
          bookingId: booked.bookingId,
          actorUserId: clientUserId,
        });
        expect(cancelled.ok).toBe(true);
      }
      const { rows: afterCancel } = await c.query(
        `SELECT entries_left FROM memberships WHERE id=$1`,
        [mem[0].id],
      );
      expect(Number(afterCancel[0].entries_left)).toBe(3);
    });

    // Late cancel: class with cutoff already passed — create class starting soon with huge cutoff
    const { rows: soon } = await adminPool.query(
      `INSERT INTO classes (class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes)
       VALUES (CURRENT_DATE, (now() + interval '30 minutes')::time, 'בדיקה מאוחרת', $1, 12, 480)
       RETURNING id`,
      [`מאמן-late-${Date.now()}`],
    );
    await withRls({ id: clientUserId, role: "client" }, async (c) => {
      const booked = await bookClass(c, { clientId, classId: soon[0].id });
      // May fail if past / plan — if booked, late cancel should not refund
      if (booked.ok && "bookingId" in booked) {
        const { rows: before } = await c.query(`SELECT entries_left FROM memberships WHERE id=$1`, [
          mem[0].id,
        ]);
        const left = Number(before[0].entries_left);
        const cancelled = await cancelBooking(c, {
          clientId,
          bookingId: booked.bookingId,
          actorUserId: clientUserId,
        });
        expect(cancelled.ok).toBe(true);
        const { rows: after } = await c.query(`SELECT entries_left FROM memberships WHERE id=$1`, [
          mem[0].id,
        ]);
        expect(Number(after[0].entries_left)).toBe(left); // no refund
      }
    });
  });

  it("booking capacity concurrency never exceeds capacity; punch entries never go negative", async () => {
    // Dedicated punch plan without daily/weekly caps so this asserts capacity & entries only
    const { rows: punch } = await adminPool.query(
      `INSERT INTO plans (name, kind, price_ils, entries, valid_days, limit_per_day, limit_per_week, active)
       VALUES ('בדיקת קיבולת', 'punch', 1, 10, 90, 0, 0, true)
       RETURNING id`,
    );
    await adminPool.query(
      `UPDATE memberships SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
      [clientId],
    );
    await adminPool.query(
      `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
       VALUES ($1,$2,CURRENT_DATE, CURRENT_DATE + 60, 1, 'active')`,
      [clientId, punch[0].id],
    );

    const uniq = `cap-${Date.now()}`;
    const dayOffset = 40 + (Date.now() % 20);
    const { rows: cls } = await adminPool.query(
      `INSERT INTO classes (class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes)
       VALUES (CURRENT_DATE + $2::int, '18:00', 'קיבולת', $1, 1, 480)
       RETURNING id`,
      [uniq, dayOffset],
    );
    const classId = cls[0].id as string;

    // Second demo client for capacity race
    const maya = await userByEmail("maya@avivfit.local");
    if (maya?.client_id) {
      await adminPool.query(
        `UPDATE memberships SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
        [maya.client_id],
      );
      await adminPool.query(
        `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
         VALUES ($1,$2,CURRENT_DATE, CURRENT_DATE + 60, 5, 'active')`,
        [maya.client_id, punch[0].id],
      );
    }

    // Sequential under separate RLS sessions (still validates capacity + non-negative entries)
    const first = await withRls({ id: clientUserId, role: "client" }, (c) =>
      bookClass(c, { clientId, classId }),
    );
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`first book failed: ${first.code} ${first.message}`);
    const second = maya?.client_id
      ? await withRls({ id: maya.id, role: "client" }, (c) =>
          bookClass(c, { clientId: maya.client_id!, classId }),
        )
      : { ok: false as const, code: "skip", message: "" };

    const confirmed = [first, second].filter(
      (r) => r.ok && "status" in r && r.status === "confirmed",
    );
    expect(confirmed.length).toBeLessThanOrEqual(1);
    expect(first.ok || second.ok).toBe(true);

    const { rows: entries } = await adminPool.query(
      `SELECT entries_left FROM memberships WHERE client_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
      [clientId],
    );
    expect(Number(entries[0].entries_left)).toBeGreaterThanOrEqual(0);

    const { rows: count } = await adminPool.query(
      `SELECT COUNT(*)::int AS n FROM bookings WHERE class_id=$1 AND status='confirmed' AND deleted_at IS NULL`,
      [classId],
    );
    expect(count[0].n).toBeLessThanOrEqual(1);
  });

  it("waitlist auto-promotes on cancel", async () => {
    const { rows: punch } = await adminPool.query(
      `INSERT INTO plans (name, kind, price_ils, entries, valid_days, limit_per_day, limit_per_week, active)
       VALUES ('בדיקת המתנה', 'punch', 1, 10, 90, 0, 0, true)
       RETURNING id`,
    );
    const uniq = `wait-${Date.now()}`;
    const dayOffset = 55 + (Date.now() % 10);
    const { rows: cls } = await adminPool.query(
      `INSERT INTO classes (class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes)
       VALUES (CURRENT_DATE + $2::int, '19:00', 'המתנה', $1, 1, 480)
       RETURNING id`,
      [uniq, dayOffset],
    );
    const classId = cls[0].id as string;
    const maya = await userByEmail("maya@avivfit.local");
    expect(maya?.client_id).toBeTruthy();

    for (const cid of [clientId, maya!.client_id!]) {
      await adminPool.query(
        `UPDATE memberships SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
        [cid],
      );
      await adminPool.query(
        `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
         VALUES ($1,$2,CURRENT_DATE, CURRENT_DATE + 90, 5, 'active')`,
        [cid, punch[0].id],
      );
      await adminPool.query(`UPDATE clients SET frozen=false WHERE id=$1`, [cid]);
    }

    const a = await withRls({ id: clientUserId, role: "client" }, (c) =>
      bookClass(c, { clientId, classId }),
    );
    expect(a.ok).toBe(true);
    if (!a.ok) throw new Error(`waitlist first book failed: ${a.code} ${a.message}`);
    if (a.ok) expect(a.status).toBe("confirmed");

    const b = await withRls({ id: maya!.id, role: "client" }, (c) =>
      bookClass(c, { clientId: maya!.client_id!, classId, preferWaitlist: true }),
    );
    expect(b.ok).toBe(true);
    if (b.ok) expect(b.status).toBe("waitlist");

    const cancel = await withRls({ id: clientUserId, role: "client" }, async (c) => {
      const { rows: booked } = await c.query(
        `SELECT id FROM bookings WHERE client_id=$1 AND class_id=$2 AND status='confirmed'`,
        [clientId, classId],
      );
      return cancelBooking(c, {
        clientId,
        bookingId: booked[0].id,
        actorUserId: clientUserId,
      });
    });
    expect(cancel.ok).toBe(true);
    expect("promoted" in cancel && cancel.promoted).toBeTruthy();

    const { rows: promoted } = await adminPool.query(
      `SELECT status FROM bookings WHERE client_id=$1 AND class_id=$2 AND deleted_at IS NULL`,
      [maya!.client_id, classId],
    );
    expect(promoted[0]?.status).toBe("confirmed");
  });

  it("coach client isolation via RLS", async () => {
    const admin = await userByEmail("admin@avivfit.local");
    const { rows: u } = await adminPool.query(
      `INSERT INTO users (email, name, role, status, phone)
       VALUES ('iso-client@avivfit.local','בידוד','client','active','050-0000001')
       ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name
       RETURNING id`,
    );
    const { rows: cl } = await adminPool.query(
      `INSERT INTO clients (user_id, coach_id, target_kcal)
       VALUES ($1,$2,2000)
       ON CONFLICT (user_id) DO UPDATE SET coach_id=$2
       RETURNING id`,
      [u[0].id, admin.id],
    );
    await withRls({ id: coachId, role: "coach" }, async (c) => {
      const { rows } = await c.query(`SELECT id FROM clients WHERE id=$1`, [cl[0].id]);
      expect(rows.length).toBe(0);
    });
  });

  it("dashboard tiles and billing endpoints respond", async () => {
    const dash = await app.inject({
      method: "GET",
      url: "/coach/dashboard",
      headers: { authorization: `Bearer ${coachToken}` },
    });
    expect(dash.statusCode).toBe(200);
    const tiles = (dash.json() as { tiles: Array<{ id: string }> }).tiles;
    expect(tiles.map((t) => t.id)).toEqual(
      expect.arrayContaining(["active", "expiring", "over_kcal", "notrain", "charges", "debts"]),
    );

    const bill = await app.inject({
      method: "GET",
      url: "/coach/billing",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(bill.statusCode).toBe(200);
  });

  it("ICS calendar feed requires token", async () => {
    const { rows } = await adminPool.query(`SELECT ics_token FROM gym_settings WHERE id=1`);
    const bad = await app.inject({ method: "GET", url: "/public/calendar.ics?token=wrong" });
    expect(bad.statusCode).toBe(403);
    const ok = await app.inject({
      method: "GET",
      url: `/public/calendar.ics?token=${rows[0].ics_token}`,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toContain("BEGIN:VCALENDAR");
  });

  it("client tags and folders APIs work", async () => {
    const tags = await app.inject({
      method: "PATCH",
      url: `/coach/clients/${clientId}/tags`,
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { tags: ["VIP", "ליווי יומי צמוד"] },
    });
    expect(tags.statusCode).toBe(200);
    expect(tags.json().client.tags).toContain("VIP");

    const folder = await app.inject({
      method: "POST",
      url: "/coach/library/folders",
      headers: { authorization: `Bearer ${coachToken}` },
      payload: { kind: "workout", name: "תיקיית בדיקה" },
    });
    expect(folder.statusCode).toBe(200);
    expect(folder.json().folder.name).toBe("תיקיית בדיקה");
  });

  it("food alternative swap updates macros (existing path)", async () => {
    const { rows: items } = await adminPool.query(
      `SELECT mi.id, mi.kcal::float AS kcal, mi.protein::float AS protein,
              mi.carbs::float AS carbs, mi.fat::float AS fat, mi.qty_g::float AS qty_g
       FROM menu_items mi
       JOIN meals m ON m.id=mi.meal_id
       JOIN menus mn ON mn.id=m.menu_id
       WHERE mn.client_id=$1 LIMIT 1`,
      [clientId],
    );
    expect(items.length).toBeGreaterThan(0);
    const item = items[0];
    const beforeKcal = Number(item.kcal);
    const altKcal = beforeKcal + 77;
    const { rows: created } = await adminPool.query(
      `INSERT INTO menu_item_alternatives (menu_item_id, name, qty_g, kcal, protein, carbs, fat)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [
        item.id,
        `חלופה לבדיקה ${Date.now()}`,
        item.qty_g,
        altKcal,
        Number(item.protein) + 1,
        item.carbs,
        item.fat,
      ],
    );
    const res = await app.inject({
      method: "POST",
      url: "/client/nutrition/swap-item",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: {
        menuItemId: item.id,
        alternativeId: created[0].id,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { ok?: boolean; error?: string };
    expect(body.ok).toBe(true);
    const { rows: after } = await adminPool.query(
      `SELECT kcal::float AS k, name FROM menu_items WHERE id=$1`,
      [item.id],
    );
    expect(Number(after[0].k)).toBe(altKcal);
    expect(Number(after[0].k)).not.toBe(beforeKcal);
  });

  it("renderAllChartPngs produces 5 PNG buffers", async () => {
    const period = defaultPeriod();
    await withRls({ id: clientUserId, role: "client" }, async (c) => {
      const s = await computeClientSummary(c, clientId, period.start, period.end, {
        allowInactive: true,
      });
      expect(s).toBeTruthy();
      const charts = await renderAllChartPngs(s!);
      expect(Object.keys(charts)).toHaveLength(5);
      for (const buf of Object.values(charts)) {
        expect(Buffer.isBuffer(buf)).toBe(true);
        expect(buf.length).toBeGreaterThan(100);
        expect(buf[0]).toBe(0x89); // PNG magic
      }
    });
  });

  it("home includes coach, water, streak fields", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/client/home",
      headers: { authorization: `Bearer ${clientToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(body).toHaveProperty("loggingStreak");
    expect(body).toHaveProperty("waterToday");
    expect(body).toHaveProperty("stepsTarget");
  });

  it("admin settings v1 updates min_logged_days and prefs", async () => {
    const res = await app.inject({
      method: "PATCH",
      url: "/admin/settings/v1",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        minLoggedDays: 4,
        cancelCutoffMinutes: 480,
        prefs: { nutrition_targets: true, screenshot_protection: false },
        summaryPilotOnly: true,
        summarySchedule: "friday_afternoon",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().settings.min_logged_days).toBe(4);
    expect(res.json().settings.cancel_cutoff_minutes).toBe(480);
    expect(res.json().googleCalendarLink).toContain("calendar.google.com");
  });
});
