import type { DbClient } from "../db/pool.js";
import { adminPool } from "../db/pool.js";
import { enqueueNotify } from "../lib/queue.js";

export async function notifyCoach(
  c: DbClient,
  opts: {
    clientId: string;
    type: string;
    body: string;
    title?: string;
    linkEntityType?: string;
    linkEntityId?: string;
  },
) {
  const { rows } = await c.query<{ coach_id: string | null }>(
    `SELECT coach_id FROM clients WHERE id = $1`,
    [opts.clientId],
  );
  const coachId = rows[0]?.coach_id;
  if (!coachId) return null;

  // Insert via admin pool so client RLS does not block RETURNING for coach recipient
  const inserted = await adminPool.query(
    `INSERT INTO notifications (recipient_user_id, client_id, ntype, title, body, link_entity_type, link_entity_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      coachId,
      opts.clientId,
      opts.type,
      opts.title ?? null,
      opts.body,
      opts.linkEntityType ?? null,
      opts.linkEntityId ?? null,
    ],
  );

  await enqueueNotify({
    notificationId: inserted.rows[0].id,
    coachId,
    clientId: opts.clientId,
    type: opts.type,
  }).catch((e) => console.warn("queue notify failed", e));

  return inserted.rows[0].id as string;
}

/** Notify any user (e.g. client waitlist promotion). */
export async function notifyUser(
  _c: DbClient,
  opts: {
    userId: string;
    clientId?: string;
    type: string;
    body: string;
    title?: string;
    linkEntityType?: string;
    linkEntityId?: string;
  },
) {
  const inserted = await adminPool.query(
    `INSERT INTO notifications (recipient_user_id, client_id, ntype, title, body, link_entity_type, link_entity_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      opts.userId,
      opts.clientId ?? null,
      opts.type,
      opts.title ?? null,
      opts.body,
      opts.linkEntityType ?? null,
      opts.linkEntityId ?? null,
    ],
  );
  await enqueueNotify({
    notificationId: inserted.rows[0].id,
    userId: opts.userId,
    clientId: opts.clientId,
    type: opts.type,
  }).catch((e) => console.warn("queue notify failed", e));
  return inserted.rows[0].id as string;
}
