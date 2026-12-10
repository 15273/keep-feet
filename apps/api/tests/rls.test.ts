import { beforeAll, describe, expect, it } from "vitest";
import { adminPool, withRls } from "../src/db/pool.js";

async function userByEmail(email: string) {
  const { rows } = await adminPool.query(
    `SELECT u.id, u.role, c.id AS client_id
     FROM users u
     LEFT JOIN clients c ON c.user_id = u.id
     WHERE u.email = $1`,
    [email],
  );
  return rows[0] as { id: string; role: string; client_id: string | null };
}

describe("RLS isolation", () => {
  beforeAll(async () => {
    // ensure seed data exists
    const { rows } = await adminPool.query(`SELECT 1 FROM users WHERE email='client@avivfit.local'`);
    if (!rows.length) {
      throw new Error("Seed data missing — run migrate + seed before tests");
    }
  });

  it("client cannot read another client's measurements", async () => {
    const noam = await userByEmail("client@avivfit.local");
    const maya = await userByEmail("maya@avivfit.local");
    expect(noam.client_id).toBeTruthy();
    expect(maya.client_id).toBeTruthy();

    const visible = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(
        `SELECT client_id FROM measurements WHERE client_id = $1 AND deleted_at IS NULL`,
        [maya.client_id],
      );
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);

    const own = await withRls({ id: noam.id, role: "client" }, async (c) => {
      const r = await c.query(
        `SELECT 1 FROM measurements WHERE client_id = $1 AND deleted_at IS NULL LIMIT 1`,
        [noam.client_id],
      );
      return r.rowCount ?? 0;
    });
    expect(own).toBeGreaterThan(0);
  });

  it("coach cannot read unassigned (orphan) client", async () => {
    const coach = await userByEmail("coach@avivfit.local");
    const orphan = await userByEmail("orphan@avivfit.local");
    expect(orphan.client_id).toBeTruthy();

    const visible = await withRls({ id: coach.id, role: "coach" }, async (c) => {
      const r = await c.query(`SELECT id FROM clients WHERE id = $1`, [orphan.client_id]);
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(0);

    const assigned = await withRls({ id: coach.id, role: "coach" }, async (c) => {
      const r = await c.query(
        `SELECT id FROM clients WHERE coach_id = $1 AND deleted_at IS NULL`,
        [coach.id],
      );
      return r.rowCount ?? 0;
    });
    expect(assigned).toBeGreaterThan(0);
  });

  it("admin can read orphan client", async () => {
    const admin = await userByEmail("admin@avivfit.local");
    const orphan = await userByEmail("orphan@avivfit.local");
    const visible = await withRls({ id: admin.id, role: "admin" }, async (c) => {
      const r = await c.query(`SELECT id FROM clients WHERE id = $1`, [orphan.client_id]);
      return r.rowCount ?? 0;
    });
    expect(visible).toBe(1);
  });
});
