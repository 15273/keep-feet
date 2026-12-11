import { adminPool, type DbClient } from "../db/pool.js";

/**
 * Materialise concrete class rows from recurring slots for [from, to] inclusive.
 * Uses admin pool (BYPASSRLS) so clients can still read the timetable under RLS.
 */
export async function ensureClassesForRange(
  _c: DbClient | null,
  fromDate: string,
  toDate: string,
): Promise<void> {
  const { rows: slots } = await adminPool.query(
    `SELECT id, dow, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes
     FROM class_slots WHERE active AND deleted_at IS NULL`,
  );
  if (!slots.length) return;

  const start = new Date(fromDate + "T12:00:00Z");
  const end = new Date(toDate + "T12:00:00Z");
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    // JS getUTCDay: 0=Sun … match our seed (0=Sunday)
    const dow = d.getUTCDay();
    for (const slot of slots) {
      if (Number(slot.dow) !== dow) continue;
      await adminPool.query(
        `INSERT INTO classes (
           slot_id, class_date, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (class_date, starts_at, coach_name) DO NOTHING`,
        [
          slot.id,
          iso,
          slot.starts_at,
          slot.class_type,
          slot.coach_name,
          slot.capacity,
          slot.cancel_cutoff_minutes,
        ],
      );
    }
  }
}

export async function getCancelCutoffMinutes(c: DbClient): Promise<number> {
  const { rows } = await c.query(
    `SELECT cancel_cutoff_minutes FROM gym_settings WHERE id=1`,
  );
  return rows[0]?.cancel_cutoff_minutes ?? 480;
}
