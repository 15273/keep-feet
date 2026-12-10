import type { DbClient } from "../db/pool.js";
import { formatDateInJerusalem, todayInJerusalem } from "../lib/time.js";

export type MembershipView = {
  id: string;
  plan_id: string;
  plan_name: string;
  plan_kind: string;
  starts_at: string;
  ends_at: string | null;
  entries_left: number | null;
  status: string;
  limit_per_day: number | null;
  limit_per_week: number | null;
  limit_per_month: number | null;
  limit_total: number | null;
  expired: boolean;
  active: boolean;
};

/** Refresh expired memberships for a client and return the latest row. */
export async function getActiveMembership(
  c: DbClient,
  clientId: string,
): Promise<MembershipView | null> {
  await c.query(
    `UPDATE memberships SET status='expired'
     WHERE client_id=$1 AND deleted_at IS NULL AND status='active'
       AND ends_at IS NOT NULL AND ends_at < CURRENT_DATE`,
    [clientId],
  );

  const { rows } = await c.query(
    `SELECT m.id, m.plan_id, m.starts_at, m.ends_at, m.entries_left, m.status,
            p.name AS plan_name, p.kind AS plan_kind,
            p.limit_per_day, p.limit_per_week, p.limit_per_month, p.limit_total
     FROM memberships m
     JOIN plans p ON p.id = m.plan_id
     WHERE m.client_id=$1 AND m.deleted_at IS NULL
     ORDER BY m.created_at DESC
     LIMIT 1`,
    [clientId],
  );
  if (!rows.length) return null;
  const m = rows[0];
  const today = todayInJerusalem();
  const endYmd = m.ends_at ? formatDateInJerusalem(m.ends_at) : null;
  const expired =
    m.status === "expired" ||
    m.status === "cancelled" ||
    (!!endYmd && endYmd < today);
  return {
    ...m,
    starts_at: m.starts_at ? formatDateInJerusalem(m.starts_at) : m.starts_at,
    ends_at: endYmd,
    expired: !!expired,
    active: !expired && m.status === "active",
  };
}

export function membershipInactiveMessage(m: MembershipView | null): string | null {
  if (!m) return "אין מנוי פעיל. ניתן לרכוש מנוי בחנות.";
  if (m.expired || !m.active) {
    return "המנוי פג תוקף. רכישה מחדש בחנות תחדש את הסטטוס.";
  }
  return null;
}
