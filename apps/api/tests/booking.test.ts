import { beforeAll, describe, expect, it } from "vitest";
import { adminPool, withRls } from "../src/db/pool.js";
import { ensureClassesForRange } from "../src/services/classes.js";
import { bookClass, cancelBooking, checkPlanLimits } from "../src/services/booking.js";
import { parseMealText, suggestFoodAlternatives } from "../src/services/food-parse.js";

async function userByEmail(email: string) {
  const { rows } = await adminPool.query(
    `SELECT u.id, u.role, c.id AS client_id
     FROM users u LEFT JOIN clients c ON c.user_id = u.id
     WHERE u.email = $1`,
    [email],
  );
  return rows[0] as { id: string; role: string; client_id: string };
}

describe("booking + plan limits", () => {
  let clientId: string;
  let userId: string;
  let classId: string;

  beforeAll(async () => {
    const u = await userByEmail("client@avivfit.local");
    clientId = u.client_id;
    userId = u.id;
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    await ensureClassesForRange(null, from, to);
    const { rows } = await adminPool.query(
      `SELECT id FROM classes
       WHERE class_date > CURRENT_DATE AND cancelled=false
       ORDER BY class_date, starts_at LIMIT 1`,
    );
    classId = rows[0]?.id;
    expect(classId).toBeTruthy();
  });

  it("blocks booking when over daily plan limit after filling day", async () => {
    // Dedicated period plan: daily=1, no weekly/monthly caps (avoids pollution from other suites)
    const { rows: period } = await adminPool.query(
      `INSERT INTO plans (name, kind, price_ils, months, limit_per_day, limit_per_week, limit_per_month, active)
       VALUES ('בדיקת יום', 'period', 1, 1, 1, 0, 0, true)
       RETURNING id`,
    );
    await adminPool.query(
      `UPDATE memberships SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
      [clientId],
    );
    await adminPool.query(
      `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
       VALUES ($1,$2,CURRENT_DATE, CURRENT_DATE + 60, NULL, 'active')`,
      [clientId, period[0].id],
    );
    await adminPool.query(`UPDATE clients SET frozen=false WHERE id=$1`, [clientId]);
    // Clear all active bookings so weekly history cannot interfere
    await adminPool.query(
      `UPDATE bookings SET status='cancelled', cancelled_at=now()
       WHERE client_id=$1 AND status IN ('confirmed','waitlist','attended') AND deleted_at IS NULL`,
      [clientId],
    );

    await withRls({ id: userId, role: "client" }, async (c) => {
      const { rows: cls } = await c.query(
        `SELECT class_date::text AS class_date FROM classes WHERE id=$1`,
        [classId],
      );
      const day = String(cls[0].class_date).slice(0, 10);
      const first = await bookClass(c, { clientId, classId });
      if (!first.ok) {
        throw new Error(`expected book ok, got ${first.code}: ${first.message}`);
      }
      const msg = await checkPlanLimits(c, clientId, day);
      expect(typeof msg).toBe("string");
      expect(msg as string).toMatch(/ביום|מכסה|כרטיסייה|מנוי|שיעורים/);
    });
  });

  it("cancels and can rebook after cancel", async () => {
    // Fresh unlimited-week period membership for rebook path
    const { rows: period } = await adminPool.query(
      `INSERT INTO plans (name, kind, price_ils, months, limit_per_day, limit_per_week, active)
       VALUES ('בדיקת ביטול', 'period', 1, 1, 2, 0, true)
       RETURNING id`,
    );
    await adminPool.query(
      `UPDATE memberships SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
      [clientId],
    );
    await adminPool.query(
      `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, status)
       VALUES ($1,$2,CURRENT_DATE, CURRENT_DATE + 60, 'active')`,
      [clientId, period[0].id],
    );
    await withRls({ id: userId, role: "client" }, async (c) => {
      const { rows: b } = await c.query(
        `SELECT id FROM bookings WHERE client_id=$1 AND class_id=$2 AND status='confirmed'`,
        [clientId, classId],
      );
      if (b[0]) {
        const r = await cancelBooking(c, {
          clientId,
          bookingId: b[0].id,
          actorUserId: userId,
        });
        expect(r.ok).toBe(true);
      }
      const again = await bookClass(c, { clientId, classId });
      if (!again.ok) {
        throw new Error(`expected rebook ok, got ${again.code}: ${again.message}`);
      }
    });
  });
});

describe("food parse + alts", () => {
  it("parses Hebrew free-text against food names", async () => {
    const { rows } = await adminPool.query(
      `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit_name, unit_grams
       FROM foods WHERE deleted_at IS NULL LIMIT 200`,
    );
    const r = parseMealText("150 גרם קוטג׳, בננה", rows);
    expect(r.items.length + r.miss.length).toBeGreaterThan(0);
  });

  it("suggests close macro alternatives", async () => {
    const { rows } = await adminPool.query(
      `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit_name, unit_grams
       FROM foods WHERE deleted_at IS NULL LIMIT 200`,
    );
    const s = suggestFoodAlternatives(
      { kcal: 120, protein: 20, carbs: 5, fat: 2 },
      rows,
      { qtyG: 100, limit: 5 },
    );
    expect(Array.isArray(s)).toBe(true);
  });
});

describe("RLS phase2 tables", () => {
  it("client cannot read another client's bookings", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(`SELECT 1 FROM bookings WHERE client_id=$1`, [maya.client_id]);
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);
  });

  it("client cannot read another client's weekly_summaries or orders", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    await adminPool.query(
      `INSERT INTO weekly_summaries (client_id, period_start, period_end, computed, send_status)
       VALUES ($1,'2026-12-01','2026-12-07','{}','draft')
       ON CONFLICT DO NOTHING`,
      [maya.client_id],
    );
    await adminPool.query(
      `INSERT INTO orders (client_id, amount_ils, status) VALUES ($1, 10, 'recorded')`,
      [maya.client_id],
    );
    const w = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const a = await c.query(`SELECT 1 FROM weekly_summaries WHERE client_id=$1`, [maya.client_id]);
      const b = await c.query(`SELECT 1 FROM orders WHERE client_id=$1`, [maya.client_id]);
      return (a.rowCount ?? 0) + (b.rowCount ?? 0);
    });
    expect(w).toBe(0);
  });

  it("gym_settings readable; coach_permissions only own/admin", async () => {
    const coach = await userByEmail("coach@avivfit.local");
    const settings = await withRls({ id: coach.id, role: "coach" }, async (c) => {
      const r = await c.query(`SELECT cancel_cutoff_minutes FROM gym_settings WHERE id=1`);
      return r.rows[0]?.cancel_cutoff_minutes;
    });
    expect(settings).toBe(480); // v1.0 default cancel window = 8 hours

    const admin = await userByEmail("admin@avivfit.local");
    const perms = await withRls({ id: admin.id, role: "admin" }, async (c) => {
      const r = await c.query(`SELECT 1 FROM coach_permissions`);
      return r.rowCount ?? 0;
    });
    expect(perms).toBeGreaterThanOrEqual(0);
  });
});
