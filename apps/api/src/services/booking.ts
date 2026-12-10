import type { DbClient } from "../db/pool.js";
import { formatDateInJerusalem, jerusalemDateTime, jerusalemWeekBounds } from "../lib/time.js";
import { getActiveMembership, membershipInactiveMessage } from "./membership.js";
import { notifyCoach } from "./notifications.js";
import { notifyUser } from "./notifications.js";

export type BookResult =
  | { ok: true; bookingId: string; status: "confirmed" | "waitlist" }
  | { ok: false; code: string; message: string };

function classDateTime(classDate: string, startsAt: string): Date {
  return jerusalemDateTime(classDate, startsAt);
}

async function countBookings(
  c: DbClient,
  clientId: string,
  opts: { day?: string; weekOf?: string; monthOf?: string },
): Promise<number> {
  const { rows } = await c.query(
    `SELECT COUNT(*)::int AS n
     FROM bookings b
     JOIN classes cl ON cl.id = b.class_id
     WHERE b.client_id=$1
       AND b.status IN ('confirmed','attended')
       AND b.deleted_at IS NULL
       AND ($2::date IS NULL OR cl.class_date = $2::date)
       AND ($3::date IS NULL OR cl.class_date >= date_trunc('week', $3::timestamp)::date
            AND cl.class_date < date_trunc('week', $3::timestamp)::date + 7)
       AND ($4::date IS NULL OR date_trunc('month', cl.class_date) = date_trunc('month', $4::date))`,
    [clientId, opts.day ?? null, opts.weekOf ?? null, opts.monthOf ?? null],
  );
  return rows[0]?.n ?? 0;
}

export async function checkPlanLimits(
  c: DbClient,
  clientId: string,
  classDate: string,
): Promise<string | null> {
  const m = await getActiveMembership(c, clientId);
  const inactive = membershipInactiveMessage(m);
  if (inactive) return inactive;
  if (!m) return "אין מנוי פעיל";

  if (m.plan_kind === "punch" && (m.entries_left == null || m.entries_left <= 0)) {
    return "אין לך כניסות בכרטיסייה. אפשר לרכוש כרטיסייה בחנות.";
  }

  if (m.limit_per_day && m.limit_per_day > 0) {
    const dayN = await countBookings(c, clientId, { day: classDate });
    if (dayN >= m.limit_per_day) {
      return `אפשר להירשם עד ${m.limit_per_day} שיעורים ביום.`;
    }
  }
  if (m.limit_per_week && m.limit_per_week > 0) {
    // Israel week is Sunday–Saturday (not Postgres date_trunc Monday week)
    const { start, end } = jerusalemWeekBounds(classDate);
    const { rows: weekRows } = await c.query(
      `SELECT COUNT(*)::int AS n
       FROM bookings b
       JOIN classes cl ON cl.id = b.class_id
       WHERE b.client_id=$1
         AND b.status IN ('confirmed','attended')
         AND b.deleted_at IS NULL
         AND cl.class_date >= $2::date AND cl.class_date <= $3::date`,
      [clientId, start, end],
    );
    const weekN = weekRows[0]?.n ?? 0;
    if (weekN >= m.limit_per_week) {
      return `הגעת למכסה של ${m.limit_per_week} שיעורים בשבוע. אפשר לשדרג בחנות.`;
    }
  }
  if (m.limit_per_month && m.limit_per_month > 0) {
    const monthN = await countBookings(c, clientId, { monthOf: classDate });
    if (monthN >= m.limit_per_month) {
      return `הגעת למכסה של ${m.limit_per_month} שיעורים בחודש.`;
    }
  }
  if (m.limit_total && m.limit_total > 0) {
    const { rows } = await c.query(
      `SELECT COUNT(*)::int AS n FROM bookings
       WHERE client_id=$1 AND status IN ('confirmed','attended') AND deleted_at IS NULL`,
      [clientId],
    );
    if ((rows[0]?.n ?? 0) >= m.limit_total) {
      return `הגעת למכסה הכוללת של ${m.limit_total} כניסות במנוי.`;
    }
  }
  return null;
}

export async function bookClass(
  c: DbClient,
  opts: { clientId: string; classId: string; preferWaitlist?: boolean },
): Promise<BookResult> {
  // Advisory lock (works under RLS; SELECT … FOR UPDATE does not for clients)
  await c.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [opts.classId]);
  const { rows: classes } = await c.query(
    `SELECT * FROM classes WHERE id=$1 AND deleted_at IS NULL`,
    [opts.classId],
  );
  const cl = classes[0];
  if (!cl) return { ok: false, code: "not_found", message: "השיעור לא נמצא" };
  if (cl.cancelled) return { ok: false, code: "cancelled", message: "השיעור בוטל" };

  const classDate = formatDateInJerusalem(cl.class_date);
  const when = classDateTime(classDate, String(cl.starts_at));
  if (when.getTime() < Date.now()) {
    return { ok: false, code: "past", message: "לא ניתן להירשם לשיעור שעבר" };
  }

  const { rows: existing } = await c.query(
    `SELECT * FROM bookings WHERE class_id=$1 AND client_id=$2 AND deleted_at IS NULL`,
    [opts.classId, opts.clientId],
  );
  if (existing[0]?.status === "confirmed" || existing[0]?.status === "waitlist") {
    return {
      ok: true,
      bookingId: existing[0].id,
      status: existing[0].status,
    };
  }

  const limitMsg = await checkPlanLimits(c, opts.clientId, classDate);
  if (limitMsg) return { ok: false, code: "plan_limit", message: limitMsg };

  const { rows: counts } = await c.query(
    `SELECT COUNT(*) FILTER (WHERE status='confirmed')::int AS confirmed
     FROM bookings WHERE class_id=$1 AND deleted_at IS NULL`,
    [opts.classId],
  );
  const confirmed = counts[0]?.confirmed ?? 0;
  const full = confirmed >= Number(cl.capacity);

  if (full && !opts.preferWaitlist) {
    return {
      ok: false,
      code: "full",
      message: "השיעור מלא. אפשר להצטרף לרשימת המתנה.",
    };
  }

  const status = full ? "waitlist" : "confirmed";
  let bookingId: string;
  if (existing[0]) {
    const { rows } = await c.query(
      `UPDATE bookings SET status=$2, cancelled_at=NULL, deleted_at=NULL, updated_at=now()
       WHERE id=$1 RETURNING id`,
      [existing[0].id, status],
    );
    bookingId = rows[0].id;
  } else {
    const { rows } = await c.query(
      `INSERT INTO bookings (class_id, client_id, status)
       VALUES ($1,$2,$3) RETURNING id`,
      [opts.classId, opts.clientId, status],
    );
    bookingId = rows[0].id;
  }

  if (status === "confirmed") {
    const m = await getActiveMembership(c, opts.clientId);
    if (m?.plan_kind === "punch" && m.entries_left != null) {
      await c.query(
        `UPDATE memberships SET entries_left = GREATEST(entries_left - 1, 0) WHERE id=$1`,
        [m.id],
      );
    }
  }

  const { rows: u } = await c.query(
    `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
    [opts.clientId],
  );
  const time = String(cl.starts_at).slice(0, 5);
  const date = classDate;
  await notifyCoach(c, {
    clientId: opts.clientId,
    type: status === "waitlist" ? "book" : "book",
    body:
      status === "waitlist"
        ? `${u[0]?.name ?? "לקוח"} ברשימת המתנה לשיעור ${time} ב-${date}`
        : `${u[0]?.name ?? "לקוח"} נרשם/ה לשיעור ${time} ב-${date}`,
    linkEntityType: "booking",
    linkEntityId: bookingId,
  });

  return { ok: true, bookingId, status };
}

export async function cancelBooking(
  c: DbClient,
  opts: { clientId: string; bookingId: string; actorUserId: string },
): Promise<BookResult | { ok: true; promoted?: string }> {
  const { rows } = await c.query(
    `SELECT b.*, cl.class_date, cl.starts_at, cl.cancel_cutoff_minutes, cl.capacity
     FROM bookings b
     JOIN classes cl ON cl.id = b.class_id
     WHERE b.id=$1 AND b.client_id=$2 AND b.deleted_at IS NULL`,
    [opts.bookingId, opts.clientId],
  );
  const b = rows[0];
  if (!b) return { ok: false, code: "not_found", message: "ההרשמה לא נמצאה" };
  if (b.status === "cancelled") return { ok: true, bookingId: b.id, status: "waitlist" };

  const when = classDateTime(formatDateInJerusalem(b.class_date), String(b.starts_at));
  const cutoffMin = Number(b.cancel_cutoff_minutes) || 60;
  const cutoffAt = when.getTime() - cutoffMin * 60_000;
  if (Date.now() > cutoffAt && b.status === "confirmed") {
    return {
      ok: false,
      code: "cutoff",
      message: `לא ניתן לבטל פחות מ-${cutoffMin} דקות לפני תחילת השיעור.`,
    };
  }

  const wasConfirmed = b.status === "confirmed";
  await c.query(
    `UPDATE bookings SET status='cancelled', cancelled_at=now() WHERE id=$1`,
    [b.id],
  );

  if (wasConfirmed) {
    const m = await getActiveMembership(c, opts.clientId);
    if (m?.plan_kind === "punch" && m.entries_left != null) {
      await c.query(
        `UPDATE memberships SET entries_left = entries_left + 1 WHERE id=$1`,
        [m.id],
      );
    }
  }

  const { rows: u } = await c.query(
    `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
    [opts.clientId],
  );
  await notifyCoach(c, {
    clientId: opts.clientId,
    type: "cancel",
    body: `${u[0]?.name ?? "לקוח"} ביטל/ה הרשמה לשיעור ${String(b.starts_at).slice(0, 5)}`,
    linkEntityType: "booking",
    linkEntityId: b.id,
  });

  let promoted: string | undefined;
  if (wasConfirmed) {
    promoted = (await promoteWaitlist(c, b.class_id)) ?? undefined;
  }

  return { ok: true, bookingId: b.id, status: "waitlist", promoted };
}

/** Promote earliest eligible waitlisted booking into a free confirmed spot; notify client. */
export async function promoteWaitlist(
  c: DbClient,
  classId: string,
): Promise<string | null> {
  await c.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [classId]);
  const { rows: counts } = await c.query(
    `SELECT cl.capacity,
            (SELECT COUNT(*)::int FROM bookings WHERE class_id=cl.id AND status='confirmed' AND deleted_at IS NULL) AS confirmed
     FROM classes cl WHERE cl.id=$1`,
    [classId],
  );
  if (!counts.length) return null;
  if (counts[0].confirmed >= counts[0].capacity) return null;

  const { rows: waiting } = await c.query(
    `SELECT b.id, b.client_id, u.id AS user_id, u.name, cl.class_date, cl.starts_at
     FROM bookings b
     JOIN clients c2 ON c2.id = b.client_id
     JOIN users u ON u.id = c2.user_id
     JOIN classes cl ON cl.id = b.class_id
     WHERE b.class_id=$1 AND b.status='waitlist' AND b.deleted_at IS NULL
     ORDER BY b.created_at ASC`,
    [classId],
  );

  for (const w of waiting) {
    const classDate = formatDateInJerusalem(w.class_date);
    const limitMsg = await checkPlanLimits(c, w.client_id, classDate);
    if (limitMsg) {
      // Plan/membership blocks this client — leave on waitlist, try the next person
      continue;
    }

    await c.query(`UPDATE bookings SET status='confirmed' WHERE id=$1`, [w.id]);
    const m = await getActiveMembership(c, w.client_id);
    if (m?.plan_kind === "punch" && m.entries_left != null) {
      await c.query(
        `UPDATE memberships SET entries_left = GREATEST(entries_left - 1, 0) WHERE id=$1`,
        [m.id],
      );
    }

    const time = String(w.starts_at).slice(0, 5);
    await notifyUser(c, {
      userId: w.user_id,
      clientId: w.client_id,
      type: "book",
      title: "התפנה מקום",
      body: `התפנה מקום בשיעור ${time} ב-${classDate} — נרשמת אוטומטית מרשימת ההמתנה.`,
      linkEntityType: "booking",
      linkEntityId: w.id,
    });

    return w.id as string;
  }

  return null;
}
