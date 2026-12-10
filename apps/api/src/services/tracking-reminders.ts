import type { DbClient } from "../db/pool.js";
import { notifyUser } from "./notifications.js";

export type ReminderKind = "weigh_in" | "nutrition" | "girth";
export type ReminderCadence = "daily" | "weekly" | "biweekly" | "monthly";

const KIND_HE: Record<ReminderKind, string> = {
  weigh_in: "שקילה שבועית",
  nutrition: "תיעוד תזונה",
  girth: "מדידת היקפים",
};

/** Next run in Asia/Jerusalem wall-clock approximated via UTC+offset-ish date math. */
export function computeNextRunAt(opts: {
  cadence: ReminderCadence;
  weekday?: number | null;
  hourLocal?: number;
  from?: Date;
}): Date {
  const from = opts.from ? new Date(opts.from) : new Date();
  const hour = opts.hourLocal ?? 9;
  const next = new Date(from);
  next.setMinutes(0, 0, 0);
  next.setHours(hour);

  if (opts.cadence === "daily") {
    if (next <= from) next.setDate(next.getDate() + 1);
    return next;
  }

  const targetDow = opts.weekday ?? 0; // 0=Sun
  if (opts.cadence === "weekly" || opts.cadence === "biweekly") {
    const cur = next.getDay();
    let add = (targetDow - cur + 7) % 7;
    if (add === 0 && next <= from) add = 7;
    next.setDate(next.getDate() + add);
    if (opts.cadence === "biweekly" && next <= from) next.setDate(next.getDate() + 14);
    return next;
  }

  // monthly — same day-of-month next month, or next weekday match
  next.setMonth(next.getMonth() + 1);
  if (opts.weekday != null) {
    const cur = next.getDay();
    const add = (targetDow - cur + 7) % 7;
    next.setDate(next.getDate() + add);
  }
  if (next <= from) next.setMonth(next.getMonth() + 1);
  return next;
}

export async function processDueReminders(c: DbClient, now = new Date()): Promise<number> {
  const { rows } = await c.query(
    `SELECT r.*, cl.user_id, u.name
     FROM tracking_reminders r
     JOIN clients cl ON cl.id = r.client_id AND cl.deleted_at IS NULL
     JOIN users u ON u.id = cl.user_id
     WHERE r.enabled AND r.deleted_at IS NULL
       AND r.next_run_at IS NOT NULL AND r.next_run_at <= $1
     ORDER BY r.next_run_at
     LIMIT 100`,
    [now.toISOString()],
  );

  let n = 0;
  for (const r of rows) {
    const kind = r.kind as ReminderKind;
    const title = KIND_HE[kind] || "תזכורת";
    const body =
      kind === "weigh_in"
        ? `${r.name}, הגיע הזמן לשקילה. עדכן/י משקל באפליקציה.`
        : kind === "girth"
          ? `${r.name}, תזכורת למדידת היקפים.`
          : `${r.name}, אל תשכח/י לתעד את הארוחות היום.`;

    await notifyUser(c, {
      userId: r.user_id,
      clientId: r.client_id,
      type: "reminder",
      title,
      body,
      linkEntityType: "tracking_reminder",
      linkEntityId: r.id,
    });

    const next = computeNextRunAt({
      cadence: r.cadence,
      weekday: r.weekday,
      hourLocal: r.hour_local,
      from: new Date(now.getTime() + 60_000),
    });

    await c.query(
      `UPDATE tracking_reminders
       SET last_sent_at = $2, next_run_at = $3, updated_at = now()
       WHERE id = $1`,
      [r.id, now.toISOString(), next.toISOString()],
    );
    n++;
  }
  return n;
}
