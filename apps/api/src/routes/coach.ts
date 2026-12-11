import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withRls } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";

export async function coachRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["coach", "admin"]));

  app.get("/coach/clients", async (req) => {
    const q = z
      .object({
        q: z.string().optional(),
        filter: z.enum(["all", "over", "notrain", "membership", "inactive"]).default("all"),
      })
      .parse(req.query);

    return withRls(req.auth!, async (c) => {
      const tagFilter = (req.query as { tag?: string }).tag;
      const { rows } = await c.query(
        `SELECT cl.id, u.name, u.email, u.phone, cl.frozen, cl.target_kcal, cl.tags,
                cl.weekly_summary_enabled,
                m.status AS membership_status, m.ends_at, m.entries_left, p.name AS plan_name, p.kind AS plan_kind,
                (SELECT COUNT(*) FROM programs pr WHERE pr.client_id=cl.id AND pr.status='done'
                   AND pr.completed_at >= date_trunc('week', now()))::int AS workouts_week,
                (SELECT COALESCE(SUM(kcal),0) FROM food_logs
                   WHERE client_id=cl.id AND eaten AND logged_on=CURRENT_DATE AND deleted_at IS NULL)::float AS today_kcal,
                (SELECT value FROM measurements WHERE client_id=cl.id AND mtype='weight' AND deleted_at IS NULL
                   ORDER BY logged_on DESC LIMIT 1) AS current_weight,
                (SELECT COALESCE(AVG(fl.day_kcal),0) FROM (
                   SELECT logged_on, SUM(kcal) AS day_kcal FROM food_logs
                   WHERE client_id=cl.id AND eaten AND logged_on >= CURRENT_DATE - 6 AND deleted_at IS NULL
                   GROUP BY logged_on
                 ) fl)::float AS avg_kcal
         FROM clients cl
         JOIN users u ON u.id = cl.user_id
         LEFT JOIN LATERAL (
           SELECT * FROM memberships WHERE client_id=cl.id AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT 1
         ) m ON true
         LEFT JOIN plans p ON p.id = m.plan_id
         WHERE cl.deleted_at IS NULL
           AND ($1::text IS NULL OR u.name ILIKE '%'||$1||'%' OR u.email ILIKE '%'||$1||'%' OR u.phone ILIKE '%'||$1||'%')
           AND ($2::text IS NULL OR $2::text = ANY(cl.tags))
         ORDER BY u.name`,
        [q.q ?? null, tagFilter ?? null],
      );

      const { rows: logDays } = await c.query(
        `SELECT client_id, COUNT(DISTINCT logged_on)::int AS days_logged
         FROM food_logs
         WHERE eaten AND deleted_at IS NULL AND logged_on >= CURRENT_DATE - 6
         GROUP BY client_id`,
      );
      const logMap = new Map(logDays.map((r) => [r.client_id, Number(r.days_logged)]));

      let list = rows.map((r) => {
        const adherence =
          r.target_kcal && r.avg_kcal
            ? Math.round((Number(r.avg_kcal) / Number(r.target_kcal)) * 100)
            : null;
        const daysLogged = logMap.get(r.id) ?? 0;
        const target = Number(r.target_kcal) || 0;
        const avg = Number(r.avg_kcal) || 0;
        const farOff =
          daysLogged > 0 && target > 0 && (avg > target * 1.15 || avg < target * 0.85);
        return {
          ...r,
          adherence,
          overTarget: r.target_kcal ? Number(r.avg_kcal) > Number(r.target_kcal) * 1.1 : false,
          daysLogged,
          noNutritionLog: daysLogged === 0,
          farOffTarget: farOff,
          expired: r.membership_status === "expired" || (r.ends_at && r.ends_at < new Date()),
        };
      });

      if (q.filter === "over") list = list.filter((r) => r.overTarget || r.farOffTarget);
      if (q.filter === "notrain") list = list.filter((r) => r.workouts_week === 0);
      if (q.filter === "membership") list = list.filter((r) => r.expired);
      if (q.filter === "inactive") list = list.filter((r) => r.frozen || r.expired);

      const nutritionSummary = {
        noLog: list.filter((r) => r.noNutritionLog).length,
        farOff: list.filter((r) => r.farOffTarget).length,
        overTarget: list.filter((r) => r.overTarget).length,
      };

      return { clients: list, nutritionSummary };
    });
  });

  app.get("/coach/clients/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT cl.*, u.name, u.email, u.phone
         FROM clients cl JOIN users u ON u.id=cl.user_id
         WHERE cl.id=$1 AND cl.deleted_at IS NULL`,
        [id],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const client = rows[0];
      const { rows: membership } = await c.query(
        `SELECT m.*, p.name AS plan_name, p.kind FROM memberships m
         JOIN plans p ON p.id=m.plan_id
         WHERE m.client_id=$1 AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1`,
        [id],
      );
      const { rows: programs } = await c.query(
        `SELECT id, name, day_label, status, sort_order FROM programs
         WHERE client_id=$1 AND deleted_at IS NULL ORDER BY sort_order`,
        [id],
      );
      const { rows: weight } = await c.query(
        `SELECT logged_on, value FROM measurements
         WHERE client_id=$1 AND mtype='weight' AND deleted_at IS NULL ORDER BY logged_on DESC LIMIT 12`,
        [id],
      );
      const { rows: recentMeals } = await c.query(
        `SELECT logged_on, SUM(kcal)::float AS kcal FROM food_logs
         WHERE client_id=$1 AND eaten AND deleted_at IS NULL AND logged_on >= CURRENT_DATE - 6
         GROUP BY logged_on ORDER BY logged_on`,
        [id],
      );
      const { rows: photos } = await c.query(
        `SELECT id, taken_on, angle FROM progress_photos
         WHERE client_id=$1 AND deleted_at IS NULL ORDER BY taken_on DESC LIMIT 20`,
        [id],
      );
      return {
        client,
        membership: membership[0] ?? null,
        programs,
        weight,
        recentMeals,
        photos,
        tabs: ["overview", "workouts", "nutrition", "measurements", "membership"],
      };
    });
  });

  app.get("/coach/notifications", async (req) => {
    const q = z
      .object({
        unreadOnly: z.coerce.boolean().optional(),
        clientId: z.string().uuid().optional(),
      })
      .parse(req.query);

    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT n.*, u.name AS client_name
         FROM notifications n
         LEFT JOIN clients cl ON cl.id = n.client_id
         LEFT JOIN users u ON u.id = cl.user_id
         WHERE n.recipient_user_id = $1
           AND n.deleted_at IS NULL
           AND ($2::boolean IS NOT TRUE OR n.read_at IS NULL)
           AND ($3::uuid IS NULL OR n.client_id = $3)
         ORDER BY n.created_at DESC
         LIMIT 100`,
        [req.auth!.userId, q.unreadOnly ?? null, q.clientId ?? null],
      );
      return { notifications: rows };
    });
  });

  app.post("/coach/notifications/:id/read", async (req) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      await c.query(
        `UPDATE notifications SET read_at = now()
         WHERE id=$1 AND recipient_user_id=$2`,
        [id, req.auth!.userId],
      );
      return { ok: true };
    });
  });

  app.post("/coach/notifications/read-all", async (req) => {
    return withRls(req.auth!, async (c) => {
      await c.query(
        `UPDATE notifications SET read_at = now()
         WHERE recipient_user_id=$1 AND read_at IS NULL`,
        [req.auth!.userId],
      );
      return { ok: true };
    });
  });
}
