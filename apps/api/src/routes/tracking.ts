import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ALL_GIRTH_AREAS } from "@avivfit/shared";
import { withRls } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { writeAudit } from "../services/audit.js";
import { notifyCoach } from "../services/notifications.js";
import {
  macrosFromFood,
  resolveQtyGrams,
  addLogToTotals,
  emptyTotals,
  remainingVsTargets,
  bmiFromKgCm,
} from "../services/nutrition-math.js";
import {
  buildNutritionReport,
  listNutritionFlags,
  nutritionReportToCsv,
} from "../services/nutrition-reports.js";
import {
  computeNextRunAt,
  type ReminderCadence,
  type ReminderKind,
} from "../services/tracking-reminders.js";
import { formatDateInJerusalem, todayInJerusalem } from "../lib/time.js";

function requireClientId(req: { auth?: { clientId: string | null } }) {
  if (!req.auth?.clientId) throw Object.assign(new Error("not a client"), { statusCode: 403 });
  return req.auth.clientId;
}

const girthEnum = z.string().refine(
  (s) => (ALL_GIRTH_AREAS as readonly string[]).includes(s),
  { message: "invalid_girth_area" },
);

async function loadFood(c: { query: Function }, foodId: string) {
  const { rows } = await c.query(
    `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
            fiber_per_100g, sugar_per_100g, sodium_mg_per_100g, unit_grams, servings
     FROM foods WHERE id=$1 AND deleted_at IS NULL`,
    [foodId],
  );
  return rows[0] ?? null;
}

async function insertFoodLog(
  c: { query: Function },
  opts: {
    clientId: string;
    mealName?: string | null;
    menuItemId?: string | null;
    foodId?: string | null;
    name: string;
    qtyG: number;
    macros: ReturnType<typeof macrosFromFood>;
    source: string;
    eaten: boolean;
    loggedOn?: string | null;
  },
) {
  const { rows } = await c.query(
    `INSERT INTO food_logs (
       client_id, logged_on, meal_name, menu_item_id, food_id, name, qty_g,
       kcal, protein, carbs, fat, fiber, sugar, sodium_mg, source, eaten
     ) VALUES (
       $1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6, $7,
       $8, $9, $10, $11, $12, $13, $14, $15, $16
     ) RETURNING *`,
    [
      opts.clientId,
      opts.loggedOn ?? null,
      opts.mealName ?? null,
      opts.menuItemId ?? null,
      opts.foodId ?? null,
      opts.name,
      opts.macros.qtyG,
      opts.macros.kcal,
      opts.macros.protein,
      opts.macros.carbs,
      opts.macros.fat,
      opts.macros.fiber,
      opts.macros.sugar,
      opts.macros.sodiumMg,
      opts.source,
      opts.eaten,
    ],
  );
  return rows[0];
}

export async function trackingClientRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["client", "admin"]));

  /** Server-side nutrition math log (food × grams/servings). */
  app.post("/client/nutrition/log", async (req, reply) => {
    const clientId = requireClientId(req);
    const body = z
      .object({
        foodId: z.string().uuid().optional(),
        name: z.string().min(1).optional(),
        qtyG: z.number().positive().optional(),
        servings: z.number().positive().optional(),
        servingName: z.string().optional(),
        mealName: z.string().optional(),
        loggedOn: z.string().optional(),
        source: z.enum(["menu", "manual", "text", "photo"]).default("manual"),
        /** Manual override when no foodId (custom entry). */
        kcal: z.number().optional(),
        protein: z.number().optional(),
        carbs: z.number().optional(),
        fat: z.number().optional(),
        fiber: z.number().optional(),
        sugar: z.number().optional(),
        sodiumMg: z.number().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      let macros;
      let foodId = body.foodId ?? null;
      let name = body.name ?? "";

      if (body.foodId) {
        const food = await loadFood(c, body.foodId);
        if (!food) {
          reply.code(404);
          return { error: "food_not_found", code: "not_found" };
        }
        const qtyG = resolveQtyGrams(food, {
          qtyG: body.qtyG,
          servings: body.servings,
          servingName: body.servingName,
        });
        macros = macrosFromFood(food, qtyG);
        name = name || food.name;
      } else {
        const qtyG = body.qtyG ?? 100;
        if (!name) {
          reply.code(400);
          return { error: "name_required", code: "validation" };
        }
        macros = {
          qtyG,
          kcal: body.kcal ?? 0,
          protein: body.protein ?? 0,
          carbs: body.carbs ?? 0,
          fat: body.fat ?? 0,
          fiber: body.fiber ?? 0,
          sugar: body.sugar ?? 0,
          sodiumMg: body.sodiumMg ?? 0,
        };
      }

      const log = await insertFoodLog(c, {
        clientId,
        mealName: body.mealName,
        foodId,
        name,
        qtyG: macros.qtyG,
        macros,
        source: body.source,
        eaten: true,
        loggedOn: body.loggedOn,
      });

      const day = body.loggedOn ?? todayInJerusalem();
      const { rows: dayLogs } = await c.query(
        `SELECT kcal, protein, carbs, fat, fiber, sugar, sodium_mg FROM food_logs
         WHERE client_id=$1 AND logged_on=$2::date AND eaten AND deleted_at IS NULL`,
        [clientId, day],
      );
      const totals = dayLogs.reduce(
        (a: ReturnType<typeof emptyTotals>, r: Record<string, unknown>) => addLogToTotals(a, r),
        emptyTotals(),
      );
      const { rows: cl } = await c.query(
        `SELECT target_kcal, target_protein, target_carbs, target_fat FROM clients WHERE id=$1`,
        [clientId],
      );
      const targets = {
        kcal: Number(cl[0]?.target_kcal) || 0,
        protein: Number(cl[0]?.target_protein) || 0,
        carbs: Number(cl[0]?.target_carbs) || 0,
        fat: Number(cl[0]?.target_fat) || 0,
      };

      const { rows: u } = await c.query(
        `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [clientId],
      );
      await notifyCoach(c, {
        clientId,
        type: "meal",
        body: `${u[0]?.name ?? "לקוח"} תיעד/ה: ${name}`,
        linkEntityType: "food_log",
        linkEntityId: log.id,
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "food_log.create",
        entityType: "food_log",
        entityId: log.id,
        meta: { source: body.source, foodId },
      });

      return {
        log,
        totals,
        remaining: remainingVsTargets(totals, targets),
        targets,
      };
    });
  });

  app.patch("/client/nutrition/logs/:id", async (req, reply) => {
    const clientId = requireClientId(req);
    const { id } = req.params as { id: string };
    const body = z
      .object({
        qtyG: z.number().positive().optional(),
        servings: z.number().positive().optional(),
        servingName: z.string().optional(),
        mealName: z.string().optional(),
        name: z.string().min(1).optional(),
        eaten: z.boolean().optional(),
        loggedOn: z.string().optional(),
        foodId: z.string().uuid().optional(),
        kcal: z.number().optional(),
        protein: z.number().optional(),
        carbs: z.number().optional(),
        fat: z.number().optional(),
        fiber: z.number().optional(),
        sugar: z.number().optional(),
        sodiumMg: z.number().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      const { rows: existing } = await c.query(
        `SELECT * FROM food_logs WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL`,
        [id, clientId],
      );
      if (!existing.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const cur = existing[0];
      const foodId = body.foodId ?? cur.food_id;
      let macros = {
        qtyG: Number(cur.qty_g),
        kcal: Number(cur.kcal),
        protein: Number(cur.protein),
        carbs: Number(cur.carbs),
        fat: Number(cur.fat),
        fiber: Number(cur.fiber) || 0,
        sugar: Number(cur.sugar) || 0,
        sodiumMg: Number(cur.sodium_mg) || 0,
      };

      if (foodId && (body.qtyG != null || body.servings != null || body.foodId || body.servingName)) {
        const food = await loadFood(c, foodId);
        if (food) {
          const qtyG = resolveQtyGrams(food, {
            qtyG: body.qtyG ?? Number(cur.qty_g),
            servings: body.servings,
            servingName: body.servingName,
          });
          macros = macrosFromFood(food, qtyG);
        }
      } else if (body.qtyG != null || body.kcal != null) {
        const qtyG = body.qtyG ?? Number(cur.qty_g);
        if (body.kcal != null || body.protein != null) {
          macros = {
            qtyG,
            kcal: body.kcal ?? Number(cur.kcal),
            protein: body.protein ?? Number(cur.protein),
            carbs: body.carbs ?? Number(cur.carbs),
            fat: body.fat ?? Number(cur.fat),
            fiber: body.fiber ?? (Number(cur.fiber) || 0),
            sugar: body.sugar ?? (Number(cur.sugar) || 0),
            sodiumMg: body.sodiumMg ?? (Number(cur.sodium_mg) || 0),
          };
        } else if (cur.food_id) {
          const food = await loadFood(c, cur.food_id);
          if (food) macros = macrosFromFood(food, qtyG);
          else macros = { ...macros, qtyG };
        } else {
          macros = { ...macros, qtyG };
        }
      }

      const { rows } = await c.query(
        `UPDATE food_logs SET
           qty_g=$3, kcal=$4, protein=$5, carbs=$6, fat=$7,
           fiber=$8, sugar=$9, sodium_mg=$10,
           meal_name=COALESCE($11, meal_name),
           name=COALESCE($12, name),
           eaten=COALESCE($13, eaten),
           logged_on=COALESCE($14::date, logged_on),
           food_id=COALESCE($15::uuid, food_id)
         WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL
         RETURNING *`,
        [
          id,
          clientId,
          macros.qtyG,
          macros.kcal,
          macros.protein,
          macros.carbs,
          macros.fat,
          macros.fiber,
          macros.sugar,
          macros.sodiumMg,
          body.mealName ?? null,
          body.name ?? null,
          body.eaten ?? null,
          body.loggedOn ?? null,
          foodId,
        ],
      );
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "food_log.update",
        entityType: "food_log",
        entityId: id,
        meta: body as Record<string, unknown>,
      });
      return { log: rows[0] };
    });
  });

  app.delete("/client/nutrition/logs/:id", async (req, reply) => {
    const clientId = requireClientId(req);
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `UPDATE food_logs SET deleted_at=now(), eaten=false
         WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL
         RETURNING id`,
        [id, clientId],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "food_log.delete",
        entityType: "food_log",
        entityId: id,
      });
      return { ok: true };
    });
  });

  app.get("/client/nutrition/day-totals", async (req) => {
    const clientId = requireClientId(req);
    const q = z.object({ date: z.string().optional() }).parse(req.query);
    const day = q.date ?? todayInJerusalem();
    return withRls(req.auth!, async (c) => {
      const { rows: logs } = await c.query(
        `SELECT * FROM food_logs
         WHERE client_id=$1 AND logged_on=$2::date AND deleted_at IS NULL
         ORDER BY created_at`,
        [clientId, day],
      );
      const eaten = logs.filter((l) => l.eaten);
      const totals = eaten.reduce(
        (a: ReturnType<typeof emptyTotals>, r: Record<string, unknown>) => addLogToTotals(a, r),
        emptyTotals(),
      );
      const { rows: cl } = await c.query(
        `SELECT target_kcal, target_protein, target_carbs, target_fat FROM clients WHERE id=$1`,
        [clientId],
      );
      const targets = {
        kcal: Number(cl[0]?.target_kcal) || 0,
        protein: Number(cl[0]?.target_protein) || 0,
        carbs: Number(cl[0]?.target_carbs) || 0,
        fat: Number(cl[0]?.target_fat) || 0,
      };
      return {
        date: day,
        logs,
        totals,
        remaining: remainingVsTargets(totals, targets),
        targets,
      };
    });
  });

  app.get("/client/nutrition/report", async (req) => {
    const clientId = requireClientId(req);
    const q = z
      .object({
        period: z.enum(["day", "week", "month"]).default("week"),
        date: z.string().optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const report = await buildNutritionReport(
        c,
        clientId,
        q.period,
        q.date ?? todayInJerusalem(),
      );
      return { report };
    });
  });

  app.get("/client/nutrition/report.csv", async (req, reply) => {
    const clientId = requireClientId(req);
    const q = z
      .object({
        period: z.enum(["day", "week", "month"]).default("week"),
        date: z.string().optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const report = await buildNutritionReport(
        c,
        clientId,
        q.period,
        q.date ?? todayInJerusalem(),
      );
      const csv = nutritionReportToCsv(report);
      reply.header("content-type", "text/csv; charset=utf-8");
      reply.header(
        "content-disposition",
        `attachment; filename="nutrition-${q.period}-${report.start}.csv"`,
      );
      return csv;
    });
  });

  app.patch("/client/measurements/:id", async (req, reply) => {
    const clientId = requireClientId(req);
    const { id } = req.params as { id: string };
    const body = z
      .object({
        value: z.number().optional(),
        bodyFatPct: z.number().min(1).max(70).optional().nullable(),
        area: z.string().optional(),
        loggedOn: z.string().optional(),
      })
      .parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `UPDATE measurements SET
           value = COALESCE($3, value),
           body_fat_pct = CASE WHEN $4::boolean THEN $5 ELSE body_fat_pct END,
           area = COALESCE($6, area),
           logged_on = COALESCE($7::date, logged_on)
         WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL
         RETURNING *`,
        [
          id,
          clientId,
          body.value ?? null,
          body.bodyFatPct !== undefined,
          body.bodyFatPct ?? null,
          body.area ?? null,
          body.loggedOn ?? null,
        ],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      return { measurement: rows[0] };
    });
  });

  app.delete("/client/measurements/:id", async (req, reply) => {
    const clientId = requireClientId(req);
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `UPDATE measurements SET deleted_at=now()
         WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL RETURNING id`,
        [id, clientId],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      return { ok: true };
    });
  });

  app.get("/client/reminders", async (req) => {
    const clientId = requireClientId(req);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT * FROM tracking_reminders
         WHERE client_id=$1 AND deleted_at IS NULL ORDER BY created_at`,
        [clientId],
      );
      return { reminders: rows };
    });
  });
}

export async function trackingCoachRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["coach", "admin"]));

  app.get("/coach/nutrition/flags", async (req) => {
    const q = z.object({ days: z.coerce.number().int().min(1).max(30).default(7) }).parse(req.query);
    return withRls(req.auth!, async (c) => {
      const flags = await listNutritionFlags(c, req.auth!.userId, q.days);
      return { flags, days: q.days };
    });
  });

  app.get("/coach/clients/:id/nutrition/report", async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = z
      .object({
        period: z.enum(["day", "week", "month"]).default("week"),
        date: z.string().optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT id FROM clients WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const report = await buildNutritionReport(
        c,
        id,
        q.period,
        q.date ?? todayInJerusalem(),
      );
      return { report };
    });
  });

  app.get("/coach/clients/:id/nutrition/report.csv", async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = z
      .object({
        period: z.enum(["day", "week", "month"]).default("week"),
        date: z.string().optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const report = await buildNutritionReport(
        c,
        id,
        q.period,
        q.date ?? todayInJerusalem(),
      );
      const csv = nutritionReportToCsv(report);
      reply.header("content-type", "text/csv; charset=utf-8");
      reply.header(
        "content-disposition",
        `attachment; filename="client-${id.slice(0, 8)}-nutrition.csv"`,
      );
      return csv;
    });
  });

  app.get("/coach/clients/:id/progress", async (req, reply) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows: cl } = await c.query(
        `SELECT height_cm FROM clients WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!cl.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      return progressPayload(c, id, Number(cl[0].height_cm) || null);
    });
  });

  app.post("/coach/clients/:id/measurements", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({
        mtype: z.enum(["weight", "girth", "steps", "water"]),
        value: z.number(),
        area: z.string().optional(),
        loggedOn: z.string().optional(),
        bodyFatPct: z.number().min(1).max(70).optional(),
      })
      .parse(req.body);

    if (body.mtype === "weight" && (body.value < 20 || body.value > 400)) {
      return reply.code(400).send({
        error: "משקל חייב להיות בין 20 ל-400 ק״ג",
        code: "weight_range",
      });
    }
    if (body.mtype === "girth" && body.area) {
      const ok = girthEnum.safeParse(body.area);
      if (!ok.success) {
        return reply.code(400).send({ error: "איזור היקף לא תקין", code: "invalid_girth" });
      }
    }

    return withRls(req.auth!, async (c) => {
      const { rows: cl } = await c.query(
        `SELECT id FROM clients WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!cl.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const unit = body.mtype === "weight" ? "kg" : body.mtype === "girth" ? "cm" : body.mtype;
      const { rows } = await c.query(
        `INSERT INTO measurements (client_id, logged_on, mtype, area, value, unit, source, body_fat_pct)
         VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6, 'manual', $7)
         RETURNING *`,
        [
          id,
          body.loggedOn ?? null,
          body.mtype,
          body.area ?? null,
          body.value,
          unit,
          body.mtype === "weight" ? (body.bodyFatPct ?? null) : null,
        ],
      );
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "measurement.create.coach",
        entityType: "measurement",
        entityId: rows[0].id,
        meta: { mtype: body.mtype, value: body.value },
      });
      return { measurement: rows[0] };
    });
  });

  app.post("/coach/clients/:id/reminders", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({
        kind: z.enum(["weigh_in", "nutrition", "girth"]),
        cadence: z.enum(["daily", "weekly", "biweekly", "monthly"]).default("weekly"),
        weekday: z.number().int().min(0).max(6).optional(),
        hourLocal: z.number().int().min(0).max(23).default(9),
        enabled: z.boolean().default(true),
        note: z.string().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      const { rows: cl } = await c.query(
        `SELECT id FROM clients WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!cl.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const next = computeNextRunAt({
        cadence: body.cadence as ReminderCadence,
        weekday: body.weekday ?? 0,
        hourLocal: body.hourLocal,
      });
      const { rows } = await c.query(
        `INSERT INTO tracking_reminders (
           client_id, kind, cadence, weekday, hour_local, enabled, next_run_at, created_by, note
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          id,
          body.kind as ReminderKind,
          body.cadence,
          body.weekday ?? 0,
          body.hourLocal,
          body.enabled,
          next.toISOString(),
          req.auth!.userId,
          body.note ?? "",
        ],
      );
      return { reminder: rows[0] };
    });
  });

  app.get("/coach/clients/:id/reminders", async (req) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT * FROM tracking_reminders
         WHERE client_id=$1 AND deleted_at IS NULL ORDER BY created_at`,
        [id],
      );
      return { reminders: rows };
    });
  });

  app.patch("/coach/reminders/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({
        enabled: z.boolean().optional(),
        cadence: z.enum(["daily", "weekly", "biweekly", "monthly"]).optional(),
        weekday: z.number().int().min(0).max(6).optional(),
        hourLocal: z.number().int().min(0).max(23).optional(),
        note: z.string().optional(),
      })
      .parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows: cur } = await c.query(
        `SELECT * FROM tracking_reminders WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!cur.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const cadence = (body.cadence ?? cur[0].cadence) as ReminderCadence;
      const weekday = body.weekday ?? cur[0].weekday;
      const hourLocal = body.hourLocal ?? cur[0].hour_local;
      const next = computeNextRunAt({ cadence, weekday, hourLocal });
      const { rows } = await c.query(
        `UPDATE tracking_reminders SET
           enabled = COALESCE($2, enabled),
           cadence = COALESCE($3, cadence),
           weekday = COALESCE($4, weekday),
           hour_local = COALESCE($5, hour_local),
           note = COALESCE($6, note),
           next_run_at = $7
         WHERE id=$1 RETURNING *`,
        [
          id,
          body.enabled ?? null,
          body.cadence ?? null,
          body.weekday ?? null,
          body.hourLocal ?? null,
          body.note ?? null,
          next.toISOString(),
        ],
      );
      return { reminder: rows[0] };
    });
  });

  app.delete("/coach/reminders/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `UPDATE tracking_reminders SET deleted_at=now(), enabled=false
         WHERE id=$1 AND deleted_at IS NULL RETURNING id`,
        [id],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      return { ok: true };
    });
  });

  app.patch("/coach/clients/:id/height", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ heightCm: z.number().min(100).max(250) }).parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `UPDATE clients SET height_cm=$2 WHERE id=$1 AND deleted_at IS NULL
         RETURNING id, height_cm`,
        [id, body.heightCm],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      return { heightCm: Number(rows[0].height_cm) };
    });
  });
}

/** Keep the latest measurement per calendar day (and area for girths). */
function latestPerDay<T extends { logged_on: string; area?: string | null }>(
  rows: T[],
): T[] {
  const map = new Map<string, T>();
  for (const row of rows) {
    const day = String(row.logged_on).slice(0, 10);
    const key = (row as { area?: string | null }).area != null
      ? `${day}|${(row as { area?: string | null }).area}`
      : day;
    map.set(key, row); // rows are ordered ASC → last write wins
  }
  return [...map.values()].sort((a, b) => {
    const d = String(a.logged_on).localeCompare(String(b.logged_on));
    if (d !== 0) return d;
    const aa = (a as { area?: string | null }).area;
    const bb = (b as { area?: string | null }).area;
    return String(aa ?? "").localeCompare(String(bb ?? ""));
  });
}

async function progressPayload(
  c: { query: Function },
  clientId: string,
  heightCm: number | null,
) {
  const { rows: weight } = await c.query(
    `SELECT id, logged_on, value, body_fat_pct, created_at FROM measurements
     WHERE client_id=$1 AND mtype='weight' AND deleted_at IS NULL
     ORDER BY logged_on, created_at`,
    [clientId],
  );
  const { rows: girths } = await c.query(
    `SELECT id, logged_on, area, value, created_at FROM measurements
     WHERE client_id=$1 AND mtype='girth' AND deleted_at IS NULL
     ORDER BY logged_on, created_at`,
    [clientId],
  );
  const { rows: steps } = await c.query(
    `SELECT id, logged_on, value, created_at FROM measurements
     WHERE client_id=$1 AND mtype='steps' AND deleted_at IS NULL
     ORDER BY logged_on, created_at`,
    [clientId],
  );
  const { rows: water } = await c.query(
    `SELECT id, logged_on, value, created_at FROM measurements
     WHERE client_id=$1 AND mtype='water' AND deleted_at IS NULL
     ORDER BY logged_on, created_at`,
    [clientId],
  );

  type WeightPt = {
    id: unknown;
    logged_on: string;
    value: number;
    bodyFatPct: number | null;
    bmi: number | null;
  };
  type GirthPt = {
    id: unknown;
    area: string;
    value: number;
    logged_on: string;
  };
  type SimplePt = { id: unknown; value: number; logged_on: string };

  const weightSeries = latestPerDay<WeightPt>(
    weight.map((w: Record<string, unknown>) => ({
      id: w.id,
      logged_on: formatDateInJerusalem(w.logged_on as string | Date),
      value: Number(w.value),
      bodyFatPct: w.body_fat_pct != null ? Number(w.body_fat_pct) : null,
      bmi: bmiFromKgCm(Number(w.value), heightCm),
    })),
  );
  const girthsFmt = latestPerDay<GirthPt>(
    girths.map((g: Record<string, unknown>) => ({
      id: g.id,
      area: g.area as string,
      value: Number(g.value),
      logged_on: formatDateInJerusalem(g.logged_on as string | Date),
    })),
  );
  const stepsFmt = latestPerDay<SimplePt>(
    steps.map((s: Record<string, unknown>) => ({
      id: s.id,
      value: Number(s.value),
      logged_on: formatDateInJerusalem(s.logged_on as string | Date),
    })),
  );
  const waterFmt = latestPerDay<SimplePt>(
    water.map((w: Record<string, unknown>) => ({
      id: w.id,
      value: Number(w.value),
      logged_on: formatDateInJerusalem(w.logged_on as string | Date),
    })),
  );

  const first = weightSeries[0];
  const last = weightSeries.at(-1);
  const deltas = {
    weightFromStart:
      first && last ? Math.round((last.value - first.value) * 10) / 10 : null,
    weightFromPrev:
      weightSeries.length >= 2
        ? Math.round(
            (weightSeries[weightSeries.length - 1].value -
              weightSeries[weightSeries.length - 2].value) *
              10,
          ) / 10
        : null,
    bodyFatFromStart:
      first?.bodyFatPct != null && last?.bodyFatPct != null
        ? Math.round((last.bodyFatPct - first.bodyFatPct) * 10) / 10
        : null,
  };

  return {
    heightCm,
    weight: weightSeries,
    girths: girthsFmt,
    steps: stepsFmt,
    water: waterFmt,
    deltas,
    bmi: last?.bmi ?? null,
  };
}

/** Enhance GET /client/progress response — called from client.ts via shared helper export. */
export { progressPayload, bmiFromKgCm };
