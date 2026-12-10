import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withRls } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { ensureClassesForRange } from "../services/classes.js";
import { bookClass, cancelBooking } from "../services/booking.js";
import { getActiveMembership } from "../services/membership.js";
import { writeAudit } from "../services/audit.js";
import { formatDateInJerusalem, todayInJerusalem } from "../lib/time.js";

function requireClientId(req: { auth?: { clientId: string | null } }) {
  if (!req.auth?.clientId) throw Object.assign(new Error("not a client"), { statusCode: 403 });
  return req.auth.clientId;
}

function rangeFromQuery(from?: string, days = 14) {
  const startYmd = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : todayInJerusalem();
  const [y, m, d] = startYmd.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + days - 1, 12, 0, 0));
  return {
    from: startYmd,
    to: end.toISOString().slice(0, 10),
  };
}

export async function scheduleRoutes(app: FastifyInstance) {
  app.get(
    "/client/schedule",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req) => {
      const clientId = requireClientId(req);
      const q = z
        .object({
          from: z.string().optional(),
          days: z.coerce.number().int().min(1).max(31).default(14),
        })
        .parse(req.query);
      const { from, to } = rangeFromQuery(q.from, q.days);

      return withRls(req.auth!, async (c) => {
        await ensureClassesForRange(c, from, to);
        const membership = await getActiveMembership(c, clientId);

        const { rows: classes } = await c.query(
          `SELECT cl.*,
                  (SELECT COUNT(*)::int FROM bookings b
                   WHERE b.class_id=cl.id AND b.status='confirmed' AND b.deleted_at IS NULL) AS confirmed_count,
                  (SELECT COUNT(*)::int FROM bookings b
                   WHERE b.class_id=cl.id AND b.status='waitlist' AND b.deleted_at IS NULL) AS waitlist_count,
                  (
                    SELECT b.status FROM bookings b
                    WHERE b.class_id=cl.id AND b.client_id=$3 AND b.deleted_at IS NULL
                      AND b.status IN ('confirmed','waitlist','attended')
                    LIMIT 1
                  ) AS my_status,
                  (
                    SELECT b.id FROM bookings b
                    WHERE b.class_id=cl.id AND b.client_id=$3 AND b.deleted_at IS NULL
                      AND b.status IN ('confirmed','waitlist','attended')
                    LIMIT 1
                  ) AS my_booking_id
           FROM classes cl
           WHERE cl.class_date BETWEEN $1::date AND $2::date
             AND cl.deleted_at IS NULL AND cl.cancelled=false
           ORDER BY cl.class_date, cl.starts_at`,
          [from, to, clientId],
        );

        const { rows: settings } = await c.query(
          `SELECT cancel_cutoff_minutes FROM gym_settings WHERE id=1`,
        );

        return {
          from,
          to,
          cancelCutoffMinutes: settings[0]?.cancel_cutoff_minutes ?? 60,
          membership: membership
            ? {
                plan: membership.plan_name,
                kind: membership.plan_kind === "punch" ? "card" : "period",
                until: membership.ends_at,
                entries: membership.entries_left,
                status: membership.status,
                expired: membership.expired,
                active: membership.active,
                limit: membership.limit_per_week,
                perDay: membership.limit_per_day,
                perMonth: membership.limit_per_month,
                perTotal: membership.limit_total,
              }
            : null,
          classes: classes.map((cl) => ({
            id: cl.id,
            date: formatDateInJerusalem(cl.class_date),
            time: String(cl.starts_at).slice(0, 5),
            type: cl.class_type,
            coach: cl.coach_name,
            capacity: Number(cl.capacity),
            confirmed: Number(cl.confirmed_count),
            waitlist: Number(cl.waitlist_count),
            free: Math.max(0, Number(cl.capacity) - Number(cl.confirmed_count)),
            myStatus: cl.my_status,
            myBookingId: cl.my_booking_id,
            cancelCutoffMinutes: cl.cancel_cutoff_minutes,
          })),
        };
      });
    },
  );

  app.get(
    "/client/membership",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req) => {
      const clientId = requireClientId(req);
      return withRls(req.auth!, async (c) => {
        const membership = await getActiveMembership(c, clientId);
        return { membership };
      });
    },
  );

  app.get(
    "/client/bookings",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req) => {
      const clientId = requireClientId(req);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `SELECT b.id, b.status, cl.class_date, cl.starts_at, cl.class_type, cl.coach_name, cl.capacity
           FROM bookings b
           JOIN classes cl ON cl.id = b.class_id
           WHERE b.client_id=$1 AND b.deleted_at IS NULL
             AND b.status IN ('confirmed','waitlist')
             AND cl.class_date >= CURRENT_DATE
           ORDER BY cl.class_date, cl.starts_at`,
          [clientId],
        );
        return { bookings: rows };
      });
    },
  );

  app.post(
    "/client/bookings",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req, reply) => {
      const clientId = requireClientId(req);
      const body = z
        .object({
          classId: z.string().uuid(),
          waitlist: z.boolean().optional(),
        })
        .parse(req.body);

      return withRls(req.auth!, async (c) => {
        const result = await bookClass(c, {
          clientId,
          classId: body.classId,
          preferWaitlist: body.waitlist,
        });
        if (!result.ok) {
          reply.code(result.code === "full" ? 409 : 400);
          return { error: result.message, code: result.code };
        }
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: result.status === "waitlist" ? "booking.waitlist" : "booking.create",
          entityType: "booking",
          entityId: result.bookingId,
          meta: { classId: body.classId },
        });
        return result;
      });
    },
  );

  app.post(
    "/client/bookings/:id/cancel",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req, reply) => {
      const clientId = requireClientId(req);
      const { id } = req.params as { id: string };
      return withRls(req.auth!, async (c) => {
        const result = await cancelBooking(c, {
          clientId,
          bookingId: id,
          actorUserId: req.auth!.userId,
        });
        if (!result.ok) {
          reply.code(400);
          return { error: result.message, code: result.code };
        }
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "booking.cancel",
          entityType: "booking",
          entityId: id,
          meta: { promoted: "promoted" in result ? result.promoted : null },
        });
        return result;
      });
    },
  );

  // Coach timetable + attendance
  app.get(
    "/coach/classes",
    { preHandler: requireAuth(["coach", "admin"]) },
    async (req) => {
      const q = z
        .object({
          from: z.string().optional(),
          days: z.coerce.number().int().min(1).max(31).default(14),
        })
        .parse(req.query);
      const { from, to } = rangeFromQuery(q.from, q.days);
      return withRls(req.auth!, async (c) => {
        await ensureClassesForRange(c, from, to);
        const { rows } = await c.query(
          `SELECT cl.*,
                  (SELECT COUNT(*)::int FROM bookings b WHERE b.class_id=cl.id AND b.status='confirmed' AND b.deleted_at IS NULL) AS confirmed_count,
                  (SELECT COUNT(*)::int FROM bookings b WHERE b.class_id=cl.id AND b.status='waitlist' AND b.deleted_at IS NULL) AS waitlist_count
           FROM classes cl
           WHERE cl.class_date BETWEEN $1::date AND $2::date AND cl.deleted_at IS NULL
           ORDER BY cl.class_date, cl.starts_at`,
          [from, to],
        );
        return {
          from,
          to,
          classes: rows.map((cl) => ({
            ...cl,
            class_date: formatDateInJerusalem(cl.class_date),
            starts_at: String(cl.starts_at).slice(0, 8),
          })),
        };
      });
    },
  );

  app.get(
    "/coach/classes/:id/roster",
    { preHandler: requireAuth(["coach", "admin"]) },
    async (req) => {
      const { id } = req.params as { id: string };
      return withRls(req.auth!, async (c) => {
        const { rows: cls } = await c.query(`SELECT * FROM classes WHERE id=$1`, [id]);
        if (!cls.length) return { error: "not_found" };
        const { rows } = await c.query(
          `SELECT b.id, b.status, b.attendance, u.name, u.phone, c2.id AS client_id
           FROM bookings b
           JOIN clients c2 ON c2.id = b.client_id
           JOIN users u ON u.id = c2.user_id
           WHERE b.class_id=$1 AND b.deleted_at IS NULL AND b.status <> 'cancelled'
           ORDER BY b.status, b.created_at`,
          [id],
        );
        return { class: cls[0], roster: rows };
      });
    },
  );

  app.post(
    "/coach/classes/:id/attendance",
    { preHandler: requireAuth(["coach", "admin"]) },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          bookingId: z.string().uuid(),
          attended: z.boolean(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        await c.query(
          `UPDATE bookings SET attendance=$2, status=CASE WHEN $2 THEN 'attended' ELSE 'no_show' END
           WHERE id=$1 AND class_id=$3`,
          [body.bookingId, body.attended, id],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "booking.attendance",
          entityType: "booking",
          entityId: body.bookingId,
          meta: { attended: body.attended, classId: id },
        });
        return { ok: true };
      });
    },
  );

  app.patch(
    "/coach/class-slots/:id",
    { preHandler: requireAuth(["coach", "admin"]) },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          capacity: z.number().int().min(1).max(12).optional(),
          cancelCutoffMinutes: z.number().int().min(0).max(24 * 60).optional(),
          active: z.boolean().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        await c.query(
          `UPDATE class_slots SET
             capacity = COALESCE($2, capacity),
             cancel_cutoff_minutes = COALESCE($3, cancel_cutoff_minutes),
             active = COALESCE($4, active)
           WHERE id=$1`,
          [id, body.capacity ?? null, body.cancelCutoffMinutes ?? null, body.active ?? null],
        );
        return { ok: true };
      });
    },
  );

  app.get(
    "/coach/class-slots",
    { preHandler: requireAuth(["coach", "admin"]) },
    async (req) => {
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `SELECT * FROM class_slots WHERE deleted_at IS NULL ORDER BY dow, starts_at`,
        );
        return { slots: rows };
      });
    },
  );
}
