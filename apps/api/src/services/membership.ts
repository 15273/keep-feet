import type { DbClient } from "../db/pool.js";
import { formatDateInJerusalem, todayInJerusalem } from "../lib/time.js";
import { writeAudit } from "./audit.js";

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
  frozen_at: string | null;
  freeze_days_accumulated: number;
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
            m.frozen_at, m.freeze_days_accumulated,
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
    (!!endYmd && endYmd < today && m.status !== "frozen");
  return {
    ...m,
    starts_at: m.starts_at ? formatDateInJerusalem(m.starts_at) : m.starts_at,
    ends_at: endYmd,
    frozen_at: m.frozen_at ? String(m.frozen_at) : null,
    freeze_days_accumulated: Number(m.freeze_days_accumulated) || 0,
    expired: !!expired,
    active: !expired && m.status === "active",
  };
}

export function membershipInactiveMessage(m: MembershipView | null): string | null {
  if (!m) return "אין מנוי פעיל. ניתן לרכוש מנוי בחנות.";
  if (m.status === "frozen") return "המנוי מוקפא כרגע.";
  if (m.expired || !m.active) {
    return "המנוי פג תוקף. רכישה מחדש בחנות תחדש את הסטטוס.";
  }
  return null;
}

/**
 * Freeze membership: status → frozen, record frozen_at.
 * Unfreeze: move ends_at forward by days frozen, clear frozen_at, write AuditLog.
 */
export async function freezeMembership(
  c: DbClient,
  opts: {
    clientId: string;
    actorUserId: string;
    freeze: boolean;
  },
): Promise<{ membership: MembershipView | null; daysShifted?: number }> {
  const m = await getActiveMembership(c, opts.clientId);
  if (!m) return { membership: null };

  if (opts.freeze) {
    if (m.status === "frozen") return { membership: m };
    await c.query(
      `UPDATE memberships SET status='frozen', frozen_at=now() WHERE id=$1`,
      [m.id],
    );
    await c.query(`UPDATE clients SET frozen=true WHERE id=$1`, [opts.clientId]);
    await writeAudit(c, {
      actorUserId: opts.actorUserId,
      action: "membership.freeze",
      entityType: "membership",
      entityId: m.id,
      meta: { clientId: opts.clientId, ends_at: m.ends_at },
    });
    return { membership: await getActiveMembership(c, opts.clientId) };
  }

  // Unfreeze — shift expiry by calendar days spent frozen
  if (m.status !== "frozen") return { membership: m };
  const { rows: fr } = await c.query(
    `SELECT frozen_at, ends_at, freeze_days_accumulated FROM memberships WHERE id=$1`,
    [m.id],
  );
  const frozenAt = fr[0]?.frozen_at ? new Date(fr[0].frozen_at) : new Date();
  const daysFrozen = Math.max(
    1,
    Math.ceil((Date.now() - frozenAt.getTime()) / 86_400_000),
  );
  const prevAccum = Number(fr[0]?.freeze_days_accumulated) || 0;
  await c.query(
    `UPDATE memberships SET
       status='active',
       frozen_at=NULL,
       freeze_days_accumulated = $2,
       ends_at = CASE
         WHEN ends_at IS NULL THEN NULL
         ELSE ends_at + ($3::int || ' days')::interval
       END
     WHERE id=$1`,
    [m.id, prevAccum + daysFrozen, daysFrozen],
  );
  await c.query(`UPDATE clients SET frozen=false WHERE id=$1`, [opts.clientId]);
  await writeAudit(c, {
    actorUserId: opts.actorUserId,
    action: "membership.unfreeze",
    entityType: "membership",
    entityId: m.id,
    meta: {
      clientId: opts.clientId,
      daysShifted: daysFrozen,
      previousEndsAt: m.ends_at,
    },
  });
  return {
    membership: await getActiveMembership(c, opts.clientId),
    daysShifted: daysFrozen,
  };
}

export async function extendMembership(
  c: DbClient,
  opts: { clientId: string; actorUserId: string; days: number },
): Promise<MembershipView | null> {
  const m = await getActiveMembership(c, opts.clientId);
  if (!m) return null;
  await c.query(
    `UPDATE memberships SET
       ends_at = COALESCE(ends_at, CURRENT_DATE) + ($2::int || ' days')::interval,
       status = CASE WHEN status='expired' THEN 'active' ELSE status END
     WHERE id=$1`,
    [m.id, opts.days],
  );
  await writeAudit(c, {
    actorUserId: opts.actorUserId,
    action: "membership.extend",
    entityType: "membership",
    entityId: m.id,
    meta: { days: opts.days, clientId: opts.clientId },
  });
  return getActiveMembership(c, opts.clientId);
}

export async function addPunchEntries(
  c: DbClient,
  opts: { clientId: string; actorUserId: string; entries: number },
): Promise<MembershipView | null> {
  const m = await getActiveMembership(c, opts.clientId);
  if (!m || m.plan_kind !== "punch") return m;
  await c.query(
    `UPDATE memberships SET entries_left = COALESCE(entries_left,0) + $2 WHERE id=$1`,
    [m.id, opts.entries],
  );
  await writeAudit(c, {
    actorUserId: opts.actorUserId,
    action: "membership.add_entries",
    entityType: "membership",
    entityId: m.id,
    meta: { entries: opts.entries, clientId: opts.clientId },
  });
  return getActiveMembership(c, opts.clientId);
}
