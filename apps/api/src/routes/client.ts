import type { FastifyInstance } from "fastify";
import { z } from "zod";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { withRls } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { notifyCoach } from "../services/notifications.js";
import { putPrivateObject, signedPrivateGetUrl, publicObjectUrl } from "../lib/s3.js";
import { parseMealText, suggestFoodAlternatives } from "../services/food-parse.js";
import { getActiveMembership } from "../services/membership.js";
import { writeAudit } from "../services/audit.js";
import { formatDateInJerusalem, todayInJerusalem } from "../lib/time.js";
import { macrosFromFood, resolveQtyGrams, bmiFromKgCm } from "../services/nutrition-math.js";
import { ALL_GIRTH_AREAS } from "@avivfit/shared";

function requireClientId(req: { auth?: { clientId: string | null; role: string } }) {
  if (!req.auth?.clientId) throw Object.assign(new Error("not a client"), { statusCode: 403 });
  return req.auth.clientId;
}

export async function clientRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["client", "admin"]));

  app.get("/client/home", async (req) => {
    const clientId = requireClientId(req);
    return withRls(req.auth!, async (c) => {
      const { rows: clients } = await c.query(
        `SELECT cl.*, u.name, u.email, u.phone,
                m.id AS membership_id, m.ends_at, m.entries_left, m.status AS membership_status,
                p.name AS plan_name, p.kind AS plan_kind, p.limit_per_week, p.limit_per_day,
                coach.name AS coach_name, coach.phone AS coach_phone,
                gs.steps_target AS gym_steps_target
         FROM clients cl
         JOIN users u ON u.id = cl.user_id
         LEFT JOIN users coach ON coach.id = cl.coach_id
         CROSS JOIN gym_settings gs
         LEFT JOIN LATERAL (
           SELECT * FROM memberships WHERE client_id = cl.id AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT 1
         ) m ON true
         LEFT JOIN plans p ON p.id = m.plan_id
         WHERE cl.id = $1 AND gs.id=1`,
        [clientId],
      );
      const client = clients[0];

      const { rows: programs } = await c.query(
        `SELECT id, name, day_label, sort_order, status, completed_at
         FROM programs WHERE client_id=$1 AND deleted_at IS NULL ORDER BY sort_order`,
        [clientId],
      );

      const today = todayInJerusalem();
      const { rows: eaten } = await c.query(
        `SELECT COALESCE(SUM(kcal),0)::float AS k,
                COALESCE(SUM(protein),0)::float AS p,
                COALESCE(SUM(carbs),0)::float AS c,
                COALESCE(SUM(fat),0)::float AS f
         FROM food_logs
         WHERE client_id=$1 AND logged_on=$2 AND eaten=true AND deleted_at IS NULL`,
        [clientId, today],
      );

      const { rows: steps } = await c.query(
        `SELECT value, logged_on FROM measurements
         WHERE client_id=$1 AND mtype='steps' AND deleted_at IS NULL
         ORDER BY logged_on DESC LIMIT 1`,
        [clientId],
      );

      const { rows: waterToday } = await c.query(
        `SELECT COALESCE(SUM(value),0)::float AS v FROM measurements
         WHERE client_id=$1 AND mtype='water' AND deleted_at IS NULL AND logged_on=$2`,
        [clientId, today],
      );

      // Logging streak: consecutive days with any food log or measurement ending today/yesterday
      const { rows: logDays } = await c.query(
        `SELECT d::text AS d FROM (
           SELECT DISTINCT logged_on AS d FROM food_logs
             WHERE client_id=$1 AND deleted_at IS NULL AND eaten
           UNION
           SELECT DISTINCT logged_on FROM measurements
             WHERE client_id=$1 AND deleted_at IS NULL
         ) x ORDER BY d DESC LIMIT 60`,
        [clientId],
      );
      let streak = 0;
      {
        let cursor = today;
        const set = new Set(logDays.map((r) => String(r.d).slice(0, 10)));
        // Allow streak to start from yesterday if today not logged yet
        if (!set.has(cursor)) {
          const y = new Date(cursor + "T12:00:00Z");
          y.setUTCDate(y.getUTCDate() - 1);
          cursor = y.toISOString().slice(0, 10);
        }
        while (set.has(cursor)) {
          streak += 1;
          const y = new Date(cursor + "T12:00:00Z");
          y.setUTCDate(y.getUTCDate() - 1);
          cursor = y.toISOString().slice(0, 10);
        }
      }

      const { rows: nextMeal } = await c.query(
        `SELECT m.id, m.name, m.meal_time
         FROM menus mn
         JOIN meals m ON m.menu_id = mn.id
         WHERE mn.client_id=$1 AND mn.deleted_at IS NULL
         ORDER BY m.meal_time NULLS LAST, m.sort_order
         LIMIT 1`,
        [clientId],
      );

      const { rows: hd } = await c.query(
        `SELECT 1 FROM health_declarations WHERE client_id=$1 AND deleted_at IS NULL LIMIT 1`,
        [clientId],
      );

      const membership = await getActiveMembership(c, clientId);
      const { rows: settings } = await c.query(
        `SELECT brand_name, logo_key FROM gym_settings WHERE id=1`,
      );

      // Israel week = Sunday–Saturday (EXTRACT(DOW): 0=Sunday)
      const { rows: weekWorkouts } = await c.query(
        `SELECT COUNT(*)::int AS n FROM workout_logs
         WHERE client_id=$1 AND finished_at IS NOT NULL AND deleted_at IS NULL
           AND logged_on >= (CURRENT_DATE - EXTRACT(DOW FROM CURRENT_DATE)::int)::date`,
        [clientId],
      );
      const { rows: nextProg } = await c.query(
        `SELECT p.id, p.name, p.day_label, p.sort_order, p.status,
                (SELECT COUNT(*)::int FROM program_exercises pe WHERE pe.program_id=p.id) AS ex_count
         FROM programs p
         WHERE p.client_id=$1 AND p.deleted_at IS NULL AND p.status IN ('todo','active')
         ORDER BY CASE p.status WHEN 'active' THEN 0 ELSE 1 END, p.sort_order
         LIMIT 1`,
        [clientId],
      );
      const { rows: nextClass } = await c.query(
        `SELECT cl.id, cl.class_date, cl.starts_at, cl.class_type, cl.coach_name, cl.capacity,
                b.id AS booking_id, b.status AS booking_status
         FROM bookings b
         JOIN classes cl ON cl.id = b.class_id
         WHERE b.client_id=$1 AND b.status='confirmed' AND b.deleted_at IS NULL
           AND cl.cancelled=false AND cl.deleted_at IS NULL
           AND (cl.class_date + cl.starts_at) >= now()
         ORDER BY cl.class_date, cl.starts_at
         LIMIT 1`,
        [clientId],
      );

      const coachPhone = client.coach_phone
        ? String(client.coach_phone).replace(/\D/g, "").replace(/^0/, "972")
        : null;
      const stepsTarget = Number(client.steps_target) || Number(client.gym_steps_target) || 10000;
      const stepsVal = steps[0] ? Number(steps[0].value) : 0;

      return {
        client: {
          id: client.id,
          name: client.name,
          targets: {
            kcal: Number(client.target_kcal),
            protein: Number(client.target_protein),
            carbs: Number(client.target_carbs),
            fat: Number(client.target_fat),
          },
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
          healthDone: !!hd.length,
          coach: client.coach_name
            ? {
                name: client.coach_name,
                phone: client.coach_phone,
                whatsappUrl: coachPhone ? `https://wa.me/${coachPhone}` : null,
              }
            : null,
        },
        branding: {
          name: settings[0]?.brand_name ?? "AVIVFIT",
          logoUrl: settings[0]?.logo_key ? publicObjectUrl(settings[0].logo_key) : null,
        },
        programs,
        todayNutrition: eaten[0],
        stepsYesterday: stepsVal,
        stepsToday: stepsVal,
        stepsTarget,
        waterToday: Number(waterToday[0]?.v) || 0,
        waterTarget: Number(client.water_target_l) || 2.5,
        loggingStreak: streak,
        workoutsThisWeek: weekWorkouts[0]?.n ?? 0,
        workoutsPlan: programs.length || 4,
        nextMeal: nextMeal[0]
          ? {
              id: nextMeal[0].id,
              name: nextMeal[0].name,
              time: nextMeal[0].meal_time ? String(nextMeal[0].meal_time).slice(0, 5) : null,
            }
          : null,
        nextWorkout: nextProg[0]
          ? {
              id: nextProg[0].id,
              name: nextProg[0].name,
              dayLabel: nextProg[0].day_label,
              status: nextProg[0].status,
              exCount: Number(nextProg[0].ex_count) || 0,
            }
          : null,
        nextClass: nextClass[0]
          ? {
              id: nextClass[0].id,
              date: formatDateInJerusalem(nextClass[0].class_date),
              startsAt: String(nextClass[0].starts_at).slice(0, 5),
              type: nextClass[0].class_type,
              coach: nextClass[0].coach_name,
              bookingId: nextClass[0].booking_id,
              bookingStatus: nextClass[0].booking_status,
            }
          : null,
      };
    });
  });

  app.get("/client/program", async (req) => {
    const clientId = requireClientId(req);
    return withRls(req.auth!, async (c) => {
      const { rows: programs } = await c.query(
        `SELECT * FROM programs WHERE client_id=$1 AND deleted_at IS NULL ORDER BY sort_order`,
        [clientId],
      );
      const out = [];
      for (const p of programs) {
        const { rows: exs } = await c.query(
          `SELECT pe.*, e.code, e.name_he, e.name_en, e.muscle_group, e.equipment,
                  e.instructions, e.anim_key, e.bodyweight,
                  e.primary_muscles, e.secondary_muscles, e.credit, e.source
           FROM program_exercises pe
           JOIN exercises e ON e.id = pe.exercise_id
           WHERE pe.program_id=$1
           ORDER BY pe.sort_order`,
          [p.id],
        );
        const withAlts = [];
        for (const ex of exs) {
          const { rows: alts } = await c.query(
            `SELECT e.id, e.code, e.name_he, e.muscle_group, e.anim_key, e.default_weight
             FROM exercise_alternatives ea
             JOIN exercises e ON e.id = ea.alternative_id
             WHERE ea.exercise_id=$1`,
            [ex.exercise_id],
          );
          const { rows: hist } = await c.query(
            `SELECT s.weight
             FROM workout_log_sets s
             JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
             JOIN workout_logs w ON w.id = le.workout_log_id
             WHERE w.client_id=$1 AND le.exercise_id=$2 AND s.done=true AND s.weight IS NOT NULL
             ORDER BY w.logged_on DESC, s.set_index
             LIMIT 8`,
            [clientId, ex.exercise_id],
          );
          withAlts.push({
            ...ex,
            alternatives: alts,
            weightHistory: hist.map((h) => Number(h.weight)).reverse(),
          });
        }
        out.push({ ...p, exercises: withAlts });
      }
      return { programs: out };
    });
  });

  app.post("/client/workouts/:programId/start", async (req) => {
    const clientId = requireClientId(req);
    const { programId } = req.params as { programId: string };
    return withRls(req.auth!, async (c) => {
      await c.query(
        `UPDATE programs SET status='active', started_at=now() WHERE id=$1 AND client_id=$2`,
        [programId, clientId],
      );
      const { rows } = await c.query(
        `INSERT INTO workout_logs (client_id, program_id, started_at, logged_on)
         VALUES ($1,$2,now(), CURRENT_DATE) RETURNING *`,
        [clientId, programId],
      );
      const log = rows[0];
      const { rows: exs } = await c.query(
        `SELECT * FROM program_exercises WHERE program_id=$1 ORDER BY sort_order`,
        [programId],
      );
      for (const ex of exs) {
        const { rows: le } = await c.query(
          `INSERT INTO workout_log_exercises (workout_log_id, exercise_id, planned_exercise_id, sort_order)
           VALUES ($1,$2,$2,$3) RETURNING id`,
          [log.id, ex.exercise_id, ex.sort_order],
        );
        for (let i = 0; i < ex.sets; i++) {
          await c.query(
            `INSERT INTO workout_log_sets (workout_log_exercise_id, set_index, weight, reps, done)
             VALUES ($1,$2,$3,$4,false)`,
            [
              le[0].id,
              i,
              ex.prescribed_weight,
              parseInt(String(ex.reps), 10) || 10,
            ],
          );
        }
      }
      return { workoutLogId: log.id };
    });
  });

  app.get("/client/workouts/:logId", async (req) => {
    const clientId = requireClientId(req);
    const { logId } = req.params as { logId: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT * FROM workout_logs WHERE id=$1 AND client_id=$2`,
        [logId, clientId],
      );
      if (!rows.length) return { error: "not_found" };
      const { rows: exs } = await c.query(
        `SELECT le.*, e.name_he, e.anim_key, e.muscle_group, e.equipment, e.instructions, e.bodyweight,
                e.primary_muscles, e.secondary_muscles, e.code, e.credit
         FROM workout_log_exercises le
         JOIN exercises e ON e.id = le.exercise_id
         WHERE le.workout_log_id=$1 ORDER BY le.sort_order`,
        [logId],
      );
      const exercises = [];
      for (const ex of exs) {
        const { rows: sets } = await c.query(
          `SELECT * FROM workout_log_sets WHERE workout_log_exercise_id=$1 ORDER BY set_index`,
          [ex.id],
        );
        exercises.push({ ...ex, sets });
      }
      return { log: rows[0], exercises };
    });
  });

  app.patch("/client/workouts/:logId/sets/:setId", async (req) => {
    const clientId = requireClientId(req);
    const { logId, setId } = req.params as { logId: string; setId: string };
    const body = z
      .object({
        weight: z.number().optional(),
        reps: z.number().int().optional(),
        done: z.boolean().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      const own = await c.query(
        `SELECT s.id FROM workout_log_sets s
         JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
         JOIN workout_logs w ON w.id = le.workout_log_id
         WHERE s.id=$1 AND w.id=$2 AND w.client_id=$3`,
        [setId, logId, clientId],
      );
      if (!own.rowCount) return { error: "not_found" };
      await c.query(
        `UPDATE workout_log_sets SET
           weight = COALESCE($2, weight),
           reps = COALESCE($3, reps),
           done = COALESCE($4, done),
           completed_at = CASE WHEN COALESCE($4, done) THEN now() ELSE completed_at END
         WHERE id=$1`,
        [setId, body.weight ?? null, body.reps ?? null, body.done ?? null],
      );
      return { ok: true };
    });
  });

  app.post("/client/workouts/:logId/swap", async (req, reply) => {
    const clientId = requireClientId(req);
    const { logId } = req.params as { logId: string };
    const body = z
      .object({
        logExerciseId: z.string().uuid(),
        newExerciseId: z.string().uuid(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      const { rows: cur } = await c.query(
        `SELECT le.exercise_id, le.planned_exercise_id
         FROM workout_log_exercises le
         JOIN workout_logs w ON w.id = le.workout_log_id
         WHERE le.id=$1 AND w.id=$2 AND w.client_id=$3`,
        [body.logExerciseId, logId, clientId],
      );
      if (!cur.length) return reply.code(404).send({ error: "not_found" });
      const baseId = cur[0].planned_exercise_id || cur[0].exercise_id;
      const { rows: allowed } = await c.query(
        `SELECT 1 FROM exercise_alternatives
         WHERE exercise_id=$1 AND alternative_id=$2
         UNION ALL
         SELECT 1 WHERE $1::uuid = $2::uuid`,
        [baseId, body.newExerciseId],
      );
      if (!allowed.length) {
        return reply.code(400).send({
          error: "התרגיל אינו ברשימת החלופות",
          code: "invalid_alternative",
        });
      }
      await c.query(
        `UPDATE workout_log_exercises le SET
           exercise_id=$2,
           swapped=true,
           planned_exercise_id = COALESCE(planned_exercise_id, exercise_id)
         FROM workout_logs w
         WHERE le.id=$1 AND le.workout_log_id=w.id AND w.id=$3 AND w.client_id=$4`,
        [body.logExerciseId, body.newExerciseId, logId, clientId],
      );
      return { ok: true };
    });
  });

  app.post("/client/workouts/:logId/finish", async (req) => {
    const clientId = requireClientId(req);
    const { logId } = req.params as { logId: string };
    return withRls(req.auth!, async (c) => {
      const { rows: stats } = await c.query(
        `SELECT COUNT(*) FILTER (WHERE s.done)::int AS sets,
                COALESCE(SUM(CASE WHEN s.done THEN s.weight * s.reps ELSE 0 END),0)::float AS vol
         FROM workout_log_sets s
         JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
         WHERE le.workout_log_id=$1`,
        [logId],
      );
      await c.query(
        `UPDATE workout_logs SET finished_at=now(), total_sets=$2, total_volume=$3 WHERE id=$1 AND client_id=$4`,
        [logId, stats[0].sets, stats[0].vol, clientId],
      );
      const { rows: logs } = await c.query(`SELECT program_id FROM workout_logs WHERE id=$1`, [logId]);
      if (logs[0]?.program_id) {
        await c.query(
          `UPDATE programs SET status='done', completed_at=now() WHERE id=$1 AND client_id=$2`,
          [logs[0].program_id, clientId],
        );
      }
      const { rows: u } = await c.query(
        `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [clientId],
      );
      await notifyCoach(c, {
        clientId,
        type: "workout",
        body: `${u[0]?.name ?? "לקוח"} סיים/ה אימון · ${stats[0].sets} סטים · ${Math.round(stats[0].vol)} ק״ג`,
        linkEntityType: "workout_log",
        linkEntityId: logId,
      });
      return { ok: true, sets: stats[0].sets, volume: stats[0].vol };
    });
  });

  app.get("/client/nutrition/today", async (req) => {
    const clientId = requireClientId(req);
    return withRls(req.auth!, async (c) => {
      const { rows: menus } = await c.query(
        `SELECT id FROM menus WHERE client_id=$1 AND active AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
        [clientId],
      );
      if (!menus.length) return { meals: [], targets: null, eaten: [] };
      const menuId = menus[0].id;
      const { rows: meals } = await c.query(
        `SELECT * FROM meals WHERE menu_id=$1 ORDER BY sort_order`,
        [menuId],
      );
      const out = [];
      for (const meal of meals) {
        const { rows: items } = await c.query(
          `SELECT * FROM menu_items WHERE meal_id=$1 ORDER BY sort_order`,
          [meal.id],
        );
        const withAlts = [];
        for (const item of items) {
          const { rows: alts } = await c.query(
            `SELECT * FROM menu_item_alternatives WHERE menu_item_id=$1 ORDER BY sort_order`,
            [item.id],
          );
          withAlts.push({ ...item, alternatives: alts });
        }
        out.push({ ...meal, items: withAlts });
      }
      const { rows: cl } = await c.query(`SELECT * FROM clients WHERE id=$1`, [clientId]);
      const today = todayInJerusalem();
      const { rows: eaten } = await c.query(
        `SELECT * FROM food_logs WHERE client_id=$1 AND logged_on=$2 AND deleted_at IS NULL ORDER BY created_at`,
        [clientId, today],
      );
      return {
        meals: out,
        targets: {
          kcal: Number(cl[0].target_kcal),
          protein: Number(cl[0].target_protein),
          carbs: Number(cl[0].target_carbs),
          fat: Number(cl[0].target_fat),
        },
        eaten,
      };
    });
  });

  app.post("/client/nutrition/ate", async (req) => {
    const clientId = requireClientId(req);
    const body = z
      .object({
        menuItemId: z.string().uuid().optional(),
        mealName: z.string().optional(),
        name: z.string(),
        qtyG: z.number().positive(),
        kcal: z.number(),
        protein: z.number(),
        carbs: z.number(),
        fat: z.number(),
        fiber: z.number().optional(),
        sugar: z.number().optional(),
        sodiumMg: z.number().optional(),
        eaten: z.boolean().default(true),
        source: z.enum(["menu", "manual", "text", "photo"]).default("menu"),
        foodId: z.string().uuid().optional(),
        loggedOn: z.string().optional(),
        servings: z.number().positive().optional(),
        servingName: z.string().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      if (body.menuItemId && body.eaten === false) {
        await c.query(
          `UPDATE food_logs SET eaten=false, deleted_at=now()
           WHERE client_id=$1 AND menu_item_id=$2 AND logged_on=CURRENT_DATE AND deleted_at IS NULL`,
          [clientId, body.menuItemId],
        );
        return { ok: true };
      }

      let qtyG = body.qtyG;
      let kcal = body.kcal;
      let protein = body.protein;
      let carbs = body.carbs;
      let fat = body.fat;
      let fiber = body.fiber ?? 0;
      let sugar = body.sugar ?? 0;
      let sodiumMg = body.sodiumMg ?? 0;

      // Prefer server-side math from food per-100g × grams/servings when foodId present.
      if (body.foodId) {
        const { rows: foods } = await c.query(
          `SELECT * FROM foods WHERE id=$1 AND deleted_at IS NULL`,
          [body.foodId],
        );
        if (foods.length) {
          qtyG = resolveQtyGrams(foods[0], {
            qtyG: body.qtyG,
            servings: body.servings,
            servingName: body.servingName,
          });
          const m = macrosFromFood(foods[0], qtyG);
          kcal = m.kcal;
          protein = m.protein;
          carbs = m.carbs;
          fat = m.fat;
          fiber = m.fiber;
          sugar = m.sugar;
          sodiumMg = m.sodiumMg;
        }
      }

      const { rows } = await c.query(
        `INSERT INTO food_logs (
          client_id, logged_on, meal_name, menu_item_id, food_id, name, qty_g,
          kcal, protein, carbs, fat, fiber, sugar, sodium_mg, source, eaten
        ) VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        RETURNING *`,
        [
          clientId,
          body.loggedOn ?? null,
          body.mealName ?? null,
          body.menuItemId ?? null,
          body.foodId ?? null,
          body.name,
          qtyG,
          kcal,
          protein,
          carbs,
          fat,
          fiber,
          sugar,
          sodiumMg,
          body.source,
          body.eaten,
        ],
      );
      const { rows: u } = await c.query(
        `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [clientId],
      );
      await notifyCoach(c, {
        clientId,
        type: "meal",
        body: `${u[0]?.name ?? "לקוח"} תיעד/ה ארוחה: ${body.name}`,
        linkEntityType: "food_log",
        linkEntityId: rows[0].id,
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "food_log.create",
        entityType: "food_log",
        entityId: rows[0].id,
        meta: { source: body.source, name: body.name },
      });
      if (body.eaten) {
        const { rows: targets } = await c.query(
          `SELECT target_kcal FROM clients WHERE id=$1`,
          [clientId],
        );
        const target = Number(targets[0]?.target_kcal) || 0;
        if (target > 0) {
          const { rows: daySum } = await c.query(
            `SELECT COALESCE(SUM(kcal),0)::float AS k FROM food_logs
             WHERE client_id=$1 AND logged_on=CURRENT_DATE AND eaten=true AND deleted_at IS NULL`,
            [clientId],
          );
          const dayKcal = Number(daySum[0]?.k) || 0;
          if (dayKcal > target * 1.15 || dayKcal < target * 0.85) {
            const dir = dayKcal > target * 1.15 ? "מעל" : "מתחת";
            await notifyCoach(c, {
              clientId,
              type: "alert",
              body: `${u[0]?.name ?? "לקוח"} ${dir} יעד קלוריות היום (${Math.round(dayKcal)}/${target})`,
              linkEntityType: "food_log",
              linkEntityId: rows[0].id,
            });
          }
        }
      }
      return { log: rows[0] };
    });
  });

  app.post("/client/nutrition/swap-item", async (req) => {
    const clientId = requireClientId(req);
    const body = z
      .object({
        menuItemId: z.string().uuid(),
        alternativeId: z.string().uuid(),
      })
      .parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows: alt } = await c.query(
        `SELECT a.* FROM menu_item_alternatives a
         JOIN menu_items mi ON mi.id = a.menu_item_id
         JOIN meals meal ON meal.id = mi.meal_id
         JOIN menus m ON m.id = meal.menu_id
         WHERE a.id=$1 AND mi.id=$2 AND m.client_id=$3`,
        [body.alternativeId, body.menuItemId, clientId],
      );
      if (!alt.length) return { error: "not_found" };
      const a = alt[0];
      await c.query(
        `UPDATE menu_items SET name=$2, qty_g=$3, kcal=$4, protein=$5, carbs=$6, fat=$7 WHERE id=$1`,
        [body.menuItemId, a.name, a.qty_g, a.kcal, a.protein, a.carbs, a.fat],
      );
      return { ok: true };
    });
  });

  app.get("/client/foods", async (req) => {
    const q = z
      .object({ q: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).optional() })
      .parse(req.query);
    const term = (q.q || "").trim();
    const limit = q.limit ?? 50;
    return withRls(req.auth!, async (c) => {
      // Fast Hebrew search: prefix (text_pattern_ops) + trigram similarity when q present.
      const { rows } = await c.query(
        `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
                fiber_per_100g, sugar_per_100g, sodium_mg_per_100g,
                unit_name, unit_grams, servings, source, owner_type, english_name
         FROM foods
         WHERE deleted_at IS NULL
           AND owner_type IN ('central','client','coach')
           AND (
             $1::text IS NULL OR $1 = ''
             OR name ILIKE $1 || '%'
             OR name % $1
             OR name ILIKE '%' || $1 || '%'
             OR COALESCE(english_name,'') ILIKE '%' || $1 || '%'
           )
         ORDER BY
           CASE
             WHEN $1::text IS NULL OR $1 = '' THEN 0
             WHEN name ILIKE $1 || '%' THEN 0
             ELSE 1
           END,
           CASE WHEN $1::text IS NULL OR $1 = '' THEN 0 ELSE similarity(name, $1) END DESC,
           name
         LIMIT $2`,
        [term || null, limit],
      );
      return { foods: rows };
    });
  });

  app.post("/client/foods", async (req) => {
    const clientId = requireClientId(req);
    const body = z
      .object({
        name: z.string().min(1),
        kcalPer100g: z.number(),
        proteinPer100g: z.number().default(0),
        carbsPer100g: z.number().default(0),
        fatPer100g: z.number().default(0),
      })
      .parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `INSERT INTO foods (
          name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
          owner_type, owner_client_id
        ) VALUES ($1,$2,$3,$4,$5,'client',$6) RETURNING *`,
        [
          body.name,
          body.kcalPer100g,
          body.proteinPer100g,
          body.carbsPer100g,
          body.fatPer100g,
          clientId,
        ],
      );
      return { food: rows[0] };
    });
  });

  app.get("/client/progress", async (req) => {
    const clientId = requireClientId(req);
    return withRls(req.auth!, async (c) => {
      const { rows: cl } = await c.query(
        `SELECT height_cm FROM clients WHERE id=$1`,
        [clientId],
      );
      const heightCm = cl[0]?.height_cm != null ? Number(cl[0].height_cm) : null;

      // Prefer shared aggregator (latest per day) from tracking routes.
      const { progressPayload } = await import("./tracking.js");
      const base = await progressPayload(c, clientId, heightCm);
      const { rows: photos } = await c.query(
        `SELECT id, taken_on, angle, storage_key FROM progress_photos
         WHERE client_id=$1 AND deleted_at IS NULL ORDER BY taken_on DESC`,
        [clientId],
      );
      const photosWithUrls = [];
      for (const p of photos) {
        photosWithUrls.push({
          ...p,
          url: await signedPrivateGetUrl(p.storage_key).catch(() => null),
        });
      }
      const { rows: exHist } = await c.query(
        `SELECT e.id, e.name_he, w.logged_on, MAX(s.weight)::float AS weight
         FROM workout_log_sets s
         JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
         JOIN workout_logs w ON w.id = le.workout_log_id
         JOIN exercises e ON e.id = le.exercise_id
         WHERE w.client_id=$1 AND s.done AND s.weight IS NOT NULL
         GROUP BY e.id, e.name_he, w.logged_on
         ORDER BY w.logged_on`,
        [clientId],
      );

      return {
        ...base,
        photos: photosWithUrls,
        exerciseHistory: exHist,
        girthAreas: ALL_GIRTH_AREAS,
      };
    });
  });

  app.post("/client/measurements", async (req, reply) => {
    const clientId = requireClientId(req);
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
    if (
      body.mtype === "girth" &&
      body.area &&
      !(ALL_GIRTH_AREAS as readonly string[]).includes(body.area)
    ) {
      return reply.code(400).send({
        error: "איזור היקף לא תקין",
        code: "invalid_girth",
      });
    }

    return withRls(req.auth!, async (c) => {
      const unit = body.mtype === "weight" ? "kg" : body.mtype === "girth" ? "cm" : body.mtype;
      const { rows } = await c.query(
        `INSERT INTO measurements (client_id, logged_on, mtype, area, value, unit, source, body_fat_pct)
         VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, $6, 'manual', $7) RETURNING *`,
        [
          clientId,
          body.loggedOn ?? null,
          body.mtype,
          body.area ?? null,
          body.value,
          unit,
          body.mtype === "weight" ? (body.bodyFatPct ?? null) : null,
        ],
      );
      const { rows: u } = await c.query(
        `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [clientId],
      );
      const { rows: cl } = await c.query(`SELECT height_cm FROM clients WHERE id=$1`, [clientId]);
      const heightCm = cl[0]?.height_cm != null ? Number(cl[0].height_cm) : null;
      const bmi =
        body.mtype === "weight" ? bmiFromKgCm(body.value, heightCm) : null;
      const bf =
        body.mtype === "weight" && body.bodyFatPct != null
          ? ` · שומן ${body.bodyFatPct}%`
          : "";
      const label =
        body.mtype === "weight"
          ? `עדכן/ה משקל: ${body.value} ק״ג${bf}`
          : body.mtype === "girth"
            ? `עדכן/ה היקף ${body.area}: ${body.value} ס״מ`
            : `עדכון ${body.mtype}: ${body.value}`;
      await notifyCoach(c, {
        clientId,
        type: body.mtype === "weight" ? "weight" : "measurement",
        body: `${u[0]?.name ?? "לקוח"} ${label}`,
        linkEntityType: "measurement",
        linkEntityId: rows[0].id,
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "measurement.create",
        entityType: "measurement",
        entityId: rows[0].id,
        meta: { mtype: body.mtype, value: body.value, bodyFatPct: body.bodyFatPct, bmi },
      });
      return { measurement: rows[0], bmi };
    });
  });

  app.post("/client/nutrition/parse-text", async (req) => {
    const body = z.object({ text: z.string().min(1) }).parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit_name, unit_grams
         FROM foods WHERE deleted_at IS NULL`,
      );
      return parseMealText(body.text, rows);
    });
  });

  app.get("/client/nutrition/suggest-alternatives", async (req) => {
    const q = z
      .object({
        kcal: z.coerce.number(),
        protein: z.coerce.number().default(0),
        carbs: z.coerce.number().default(0),
        fat: z.coerce.number().default(0),
        qtyG: z.coerce.number().default(100),
        excludeName: z.string().optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit_name, unit_grams
         FROM foods WHERE deleted_at IS NULL AND owner_type IN ('central','client')`,
      );
      return {
        suggestions: suggestFoodAlternatives(
          { kcal: q.kcal, protein: q.protein, carbs: q.carbs, fat: q.fat },
          rows,
          { qtyG: q.qtyG, excludeName: q.excludeName },
        ),
      };
    });
  });

  app.get("/client/notifications", async (req) => {
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT * FROM notifications
         WHERE recipient_user_id=$1 AND deleted_at IS NULL
         ORDER BY created_at DESC LIMIT 50`,
        [req.auth!.userId],
      );
      return { notifications: rows };
    });
  });

  app.post("/client/notifications/:id/read", async (req) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      await c.query(
        `UPDATE notifications SET read_at=now() WHERE id=$1 AND recipient_user_id=$2`,
        [id, req.auth!.userId],
      );
      return { ok: true };
    });
  });

  app.post("/client/photos", async (req) => {
    const clientId = requireClientId(req);
    const mp = await req.file();
    if (!mp) return { error: "file_required" };
    const angle = (mp.fields as Record<string, { value?: string }>)?.angle?.value ?? "front";
    const buf = await mp.toBuffer();
    const compressed = await sharp(buf)
      .rotate()
      .resize({ width: 700, height: 700, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    const key = `body-photos/${clientId}/${randomUUID()}.jpg`;
    await putPrivateObject(key, compressed, "image/jpeg");

    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `INSERT INTO progress_photos (client_id, angle, storage_key, content_type, bytes)
         VALUES ($1,$2,$3,'image/jpeg',$4) RETURNING id, taken_on, angle`,
        [clientId, angle, key, compressed.length],
      );
      const { rows: u } = await c.query(
        `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [clientId],
      );
      await notifyCoach(c, {
        clientId,
        type: "photo",
        body: `${u[0]?.name ?? "לקוח"} העלה/תה תמונת גוף`,
        linkEntityType: "progress_photo",
        linkEntityId: rows[0].id,
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "photo.create",
        entityType: "progress_photo",
        entityId: rows[0].id,
        meta: { angle },
      });
      const url = await signedPrivateGetUrl(key);
      return { photo: { ...rows[0], url } };
    });
  });

  // C21 — photo meal: multipart photo + ingredients JSON → food_logs source=photo
  app.post("/client/nutrition/photo-meal", async (req, reply) => {
    const clientId = requireClientId(req);
    const mp = await req.file();
    if (!mp) return reply.code(400).send({ error: "file_required", code: "file_required" });
    const fields = mp.fields as Record<string, { value?: string } | { value?: string }[]>;
    const fieldVal = (k: string) => {
      const f = fields?.[k];
      if (!f) return undefined;
      if (Array.isArray(f)) return f[0]?.value;
      return f.value;
    };
    let ingredients: Array<{
      name: string;
      qtyG: number;
      kcal: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      foodId?: string;
    }> = [];
    const raw = fieldVal("ingredients") || fieldVal("ingredientsJson");
    if (raw) {
      try {
        ingredients = JSON.parse(raw);
      } catch {
        return reply.code(400).send({ error: "ingredients_invalid", code: "validation" });
      }
    }
    const mealName = fieldVal("mealName") || "ארוחה מתמונה";
    if (!Array.isArray(ingredients) || !ingredients.length) {
      return reply.code(400).send({ error: "ingredients_required", code: "validation" });
    }
    const buf = await mp.toBuffer();
    let compressed = buf;
    try {
      compressed = await sharp(buf)
        .rotate()
        .resize({ width: 700, height: 700, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
    } catch (e) {
      app.log.warn({ err: e }, "meal photo compress failed; storing original");
    }
    const key = `meal-photos/${clientId}/${randomUUID()}.jpg`;
    try {
      await putPrivateObject(key, compressed, "image/jpeg");
    } catch (e) {
      app.log.warn({ err: e }, "meal photo S3 upload failed");
    }

    return withRls(req.auth!, async (c) => {
      const logs = [];
      for (const ing of ingredients) {
        let qtyG = ing.qtyG;
        let kcal = ing.kcal;
        let protein = ing.protein ?? 0;
        let carbs = ing.carbs ?? 0;
        let fat = ing.fat ?? 0;
        let fiber = 0;
        let sugar = 0;
        let sodiumMg = 0;
        if (ing.foodId) {
          const { rows: foods } = await c.query(
            `SELECT * FROM foods WHERE id=$1 AND deleted_at IS NULL`,
            [ing.foodId],
          );
          if (foods.length) {
            const m = macrosFromFood(foods[0], qtyG);
            kcal = m.kcal;
            protein = m.protein;
            carbs = m.carbs;
            fat = m.fat;
            fiber = m.fiber;
            sugar = m.sugar;
            sodiumMg = m.sodiumMg;
          }
        }
        const { rows } = await c.query(
          `INSERT INTO food_logs (
             client_id, meal_name, food_id, name, qty_g, kcal, protein, carbs, fat,
             fiber, sugar, sodium_mg, source, eaten
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'photo',true) RETURNING *`,
          [
            clientId,
            mealName,
            ing.foodId ?? null,
            ing.name,
            qtyG,
            kcal,
            protein,
            carbs,
            fat,
            fiber,
            sugar,
            sodiumMg,
          ],
        );
        logs.push(rows[0]);
      }
      const { rows: u } = await c.query(
        `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [clientId],
      );
      await notifyCoach(c, {
        clientId,
        type: "meal",
        body: `${u[0]?.name ?? "לקוח"} תיעד/ה ארוחה מתמונה (${logs.length} פריטים)`,
        linkEntityType: "food_log",
        linkEntityId: logs[0]?.id,
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "food_log.photo_meal",
        entityType: "food_log",
        entityId: logs[0]?.id,
        meta: { photoKey: key, count: logs.length },
      });
      const url = await signedPrivateGetUrl(key).catch(() => null);
      return { logs, photoKey: key, photoUrl: url };
    });
  });
}
