import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withRls } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { requireCoachPerm } from "../plugins/coach-perms.js";
import { writeAudit } from "../services/audit.js";

export async function coachEditRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["coach", "admin"]));

  // M15 — edit nutrition targets
  app.patch(
    "/coach/clients/:id/targets",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          kcal: z.number().positive().optional(),
          protein: z.number().nonnegative().optional(),
          carbs: z.number().nonnegative().optional(),
          fat: z.number().nonnegative().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE clients SET
             target_kcal = COALESCE($2, target_kcal),
             target_protein = COALESCE($3, target_protein),
             target_carbs = COALESCE($4, target_carbs),
             target_fat = COALESCE($5, target_fat)
           WHERE id=$1 AND deleted_at IS NULL
           RETURNING id, target_kcal, target_protein, target_carbs, target_fat`,
          [id, body.kcal ?? null, body.protein ?? null, body.carbs ?? null, body.fat ?? null],
        );
        if (!rows.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "client.targets",
          entityType: "client",
          entityId: id,
          meta: body as Record<string, unknown>,
        });
        return {
          targets: {
            kcal: Number(rows[0].target_kcal),
            protein: Number(rows[0].target_protein),
            carbs: Number(rows[0].target_carbs),
            fat: Number(rows[0].target_fat),
          },
        };
      });
    },
  );

  // M8 — workout templates
  app.get("/coach/templates", async (req) => {
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT t.*,
                (SELECT COUNT(*)::int FROM workout_template_exercises e WHERE e.template_id=t.id) AS exercise_count
         FROM workout_templates t
         WHERE t.deleted_at IS NULL
         ORDER BY t.name`,
      );
      return { templates: rows };
    });
  });

  app.post(
    "/coach/templates",
    { preHandler: requireCoachPerm("can_edit_programs") },
    async (req) => {
      const body = z
        .object({
          code: z.string().optional(),
          name: z.string().min(1),
          exercises: z
            .array(
              z.object({
                exerciseId: z.string().uuid(),
                sets: z.number().int().positive().default(3),
                reps: z.string().default("10"),
                restSec: z.number().int().nonnegative().default(60),
                sortOrder: z.number().int().optional(),
              }),
            )
            .default([]),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO workout_templates (code, name, created_by)
           VALUES ($1,$2,$3) RETURNING *`,
          [body.code ?? null, body.name, req.auth!.userId],
        );
        const tpl = rows[0];
        for (let i = 0; i < body.exercises.length; i++) {
          const ex = body.exercises[i];
          await c.query(
            `INSERT INTO workout_template_exercises (template_id, exercise_id, sort_order, sets, reps, rest_sec)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [tpl.id, ex.exerciseId, ex.sortOrder ?? i, ex.sets, ex.reps, ex.restSec],
          );
        }
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "template.create",
          entityType: "workout_template",
          entityId: tpl.id,
          meta: { name: body.name },
        });
        return { template: tpl };
      });
    },
  );

  app.post(
    "/coach/templates/:id/assign",
    { preHandler: requireCoachPerm("can_edit_programs") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          clientId: z.string().uuid(),
          name: z.string().optional(),
          dayLabel: z.string().optional(),
          sortOrder: z.number().int().optional(),
          exercises: z
            .array(
              z.object({
                exerciseId: z.string().uuid(),
                sets: z.number().int().positive().optional(),
                reps: z.string().optional(),
                restSec: z.number().int().optional(),
                prescribedWeight: z.number().optional(),
                sortOrder: z.number().int().optional(),
              }),
            )
            .optional(),
        })
        .parse(req.body);

      return withRls(req.auth!, async (c) => {
        const { rows: tpls } = await c.query(
          `SELECT * FROM workout_templates WHERE id=$1 AND deleted_at IS NULL`,
          [id],
        );
        if (!tpls.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        const tpl = tpls[0];
        const { rows: te } = await c.query(
          `SELECT * FROM workout_template_exercises WHERE template_id=$1 ORDER BY sort_order`,
          [id],
        );
        const { rows: programs } = await c.query(
          `INSERT INTO programs (client_id, template_id, name, day_label, sort_order, status)
           VALUES ($1,$2,$3,$4,$5,'todo') RETURNING *`,
          [
            body.clientId,
            id,
            body.name ?? tpl.name,
            body.dayLabel ?? null,
            body.sortOrder ?? 0,
          ],
        );
        const program = programs[0];
        const custom = body.exercises;
        if (custom?.length) {
          for (let i = 0; i < custom.length; i++) {
            const ex = custom[i];
            await c.query(
              `INSERT INTO program_exercises (program_id, exercise_id, sort_order, sets, reps, rest_sec, prescribed_weight)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [
                program.id,
                ex.exerciseId,
                ex.sortOrder ?? i,
                ex.sets ?? 3,
                ex.reps ?? "10",
                ex.restSec ?? 60,
                ex.prescribedWeight ?? null,
              ],
            );
          }
        } else {
          for (const ex of te) {
            await c.query(
              `INSERT INTO program_exercises (program_id, exercise_id, sort_order, sets, reps, rest_sec)
               VALUES ($1,$2,$3,$4,$5,$6)`,
              [program.id, ex.exercise_id, ex.sort_order, ex.sets, ex.reps, ex.rest_sec],
            );
          }
        }
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "template.assign",
          entityType: "program",
          entityId: program.id,
          meta: { templateId: id, clientId: body.clientId },
        });
        return { program };
      });
    },
  );

  // M4 / M8 — edit program exercises
  app.patch(
    "/coach/clients/:id/programs/:programId",
    { preHandler: requireCoachPerm("can_edit_programs") },
    async (req, reply) => {
      const { id, programId } = req.params as { id: string; programId: string };
      const body = z
        .object({
          name: z.string().optional(),
          dayLabel: z.string().optional(),
          sortOrder: z.number().int().optional(),
          exercises: z
            .array(
              z.object({
                id: z.string().uuid().optional(),
                exerciseId: z.string().uuid(),
                sets: z.number().int().positive().default(3),
                reps: z.string().default("10"),
                restSec: z.number().int().nonnegative().default(60),
                prescribedWeight: z.number().nullable().optional(),
                sortOrder: z.number().int().optional(),
              }),
            )
            .optional(),
        })
        .parse(req.body);

      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE programs SET
             name = COALESCE($3, name),
             day_label = COALESCE($4, day_label),
             sort_order = COALESCE($5, sort_order)
           WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL
           RETURNING *`,
          [programId, id, body.name ?? null, body.dayLabel ?? null, body.sortOrder ?? null],
        );
        if (!rows.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        if (body.exercises) {
          await c.query(`DELETE FROM program_exercises WHERE program_id=$1`, [programId]);
          for (let i = 0; i < body.exercises.length; i++) {
            const ex = body.exercises[i];
            await c.query(
              `INSERT INTO program_exercises (program_id, exercise_id, sort_order, sets, reps, rest_sec, prescribed_weight)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [
                programId,
                ex.exerciseId,
                ex.sortOrder ?? i,
                ex.sets,
                ex.reps,
                ex.restSec,
                ex.prescribedWeight ?? null,
              ],
            );
          }
        }
        const { rows: exs } = await c.query(
          `SELECT * FROM program_exercises WHERE program_id=$1 ORDER BY sort_order`,
          [programId],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "program.update",
          entityType: "program",
          entityId: programId,
          meta: { clientId: id },
        });
        return { program: rows[0], exercises: exs };
      });
    },
  );

  // M11 — menu builder CRUD
  app.post(
    "/coach/clients/:id/menu/meals",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          name: z.string().min(1),
          mealTime: z.string().optional(),
          sortOrder: z.number().int().optional(),
          menuId: z.string().uuid().optional(),
          menuName: z.string().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        let menuId = body.menuId;
        if (!menuId) {
          const { rows: menus } = await c.query(
            `SELECT id FROM menus WHERE client_id=$1 AND active AND deleted_at IS NULL
             ORDER BY created_at DESC LIMIT 1`,
            [id],
          );
          if (menus.length) {
            menuId = menus[0].id;
          } else {
            const { rows: created } = await c.query(
              `INSERT INTO menus (client_id, name, active) VALUES ($1,$2,true) RETURNING id`,
              [id, body.menuName ?? "תפריט יומי"],
            );
            menuId = created[0].id;
          }
        }
        const { rows } = await c.query(
          `INSERT INTO meals (menu_id, name, meal_time, sort_order)
           VALUES ($1,$2,$3::time,$4) RETURNING *`,
          [menuId, body.name, body.mealTime ?? null, body.sortOrder ?? 0],
        );
        return { meal: rows[0], menuId };
      });
    },
  );

  app.patch(
    "/coach/clients/:id/menu/meals/:mealId",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id, mealId } = req.params as { id: string; mealId: string };
      const body = z
        .object({
          name: z.string().optional(),
          mealTime: z.string().nullable().optional(),
          sortOrder: z.number().int().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE meals m SET
             name = COALESCE($3, m.name),
             meal_time = COALESCE($4::time, m.meal_time),
             sort_order = COALESCE($5, m.sort_order)
           FROM menus menu
           WHERE m.id=$1 AND m.menu_id=menu.id AND menu.client_id=$2
           RETURNING m.*`,
          [mealId, id, body.name ?? null, body.mealTime ?? null, body.sortOrder ?? null],
        );
        if (!rows.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        return { meal: rows[0] };
      });
    },
  );

  app.delete(
    "/coach/clients/:id/menu/meals/:mealId",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id, mealId } = req.params as { id: string; mealId: string };
      return withRls(req.auth!, async (c) => {
        const { rowCount } = await c.query(
          `DELETE FROM meals m
           USING menus menu
           WHERE m.id=$1 AND m.menu_id=menu.id AND menu.client_id=$2`,
          [mealId, id],
        );
        if (!rowCount) {
          reply.code(404);
          return { error: "not_found" };
        }
        return { ok: true };
      });
    },
  );

  app.post(
    "/coach/clients/:id/menu/items",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          mealId: z.string().uuid(),
          foodId: z.string().uuid().optional(),
          name: z.string().min(1),
          qtyG: z.number().positive(),
          kcal: z.number(),
          protein: z.number().default(0),
          carbs: z.number().default(0),
          fat: z.number().default(0),
          sortOrder: z.number().int().optional(),
          alternatives: z
            .array(
              z.object({
                foodId: z.string().uuid().optional(),
                name: z.string(),
                qtyG: z.number().positive(),
                kcal: z.number(),
                protein: z.number().default(0),
                carbs: z.number().default(0),
                fat: z.number().default(0),
              }),
            )
            .optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const own = await c.query(
          `SELECT m.id FROM meals m JOIN menus menu ON menu.id=m.menu_id
           WHERE m.id=$1 AND menu.client_id=$2`,
          [body.mealId, id],
        );
        if (!own.rowCount) {
          reply.code(404);
          return { error: "not_found" };
        }
        const { rows } = await c.query(
          `INSERT INTO menu_items (meal_id, food_id, name, qty_g, kcal, protein, carbs, fat, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [
            body.mealId,
            body.foodId ?? null,
            body.name,
            body.qtyG,
            body.kcal,
            body.protein,
            body.carbs,
            body.fat,
            body.sortOrder ?? 0,
          ],
        );
        const item = rows[0];
        if (body.alternatives?.length) {
          for (let i = 0; i < body.alternatives.length; i++) {
            const a = body.alternatives[i];
            await c.query(
              `INSERT INTO menu_item_alternatives (menu_item_id, food_id, name, qty_g, kcal, protein, carbs, fat, sort_order)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
              [
                item.id,
                a.foodId ?? null,
                a.name,
                a.qtyG,
                a.kcal,
                a.protein,
                a.carbs,
                a.fat,
                i,
              ],
            );
          }
        }
        return { item };
      });
    },
  );

  app.patch(
    "/coach/clients/:id/menu/items/:itemId",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id, itemId } = req.params as { id: string; itemId: string };
      const body = z
        .object({
          name: z.string().optional(),
          qtyG: z.number().positive().optional(),
          kcal: z.number().optional(),
          protein: z.number().optional(),
          carbs: z.number().optional(),
          fat: z.number().optional(),
          sortOrder: z.number().int().optional(),
          foodId: z.string().uuid().nullable().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE menu_items mi SET
             name = COALESCE($3, mi.name),
             qty_g = COALESCE($4, mi.qty_g),
             kcal = COALESCE($5, mi.kcal),
             protein = COALESCE($6, mi.protein),
             carbs = COALESCE($7, mi.carbs),
             fat = COALESCE($8, mi.fat),
             sort_order = COALESCE($9, mi.sort_order),
             food_id = COALESCE($10, mi.food_id)
           FROM meals m
           JOIN menus menu ON menu.id = m.menu_id
           WHERE mi.id=$1 AND mi.meal_id=m.id AND menu.client_id=$2
           RETURNING mi.*`,
          [
            itemId,
            id,
            body.name ?? null,
            body.qtyG ?? null,
            body.kcal ?? null,
            body.protein ?? null,
            body.carbs ?? null,
            body.fat ?? null,
            body.sortOrder ?? null,
            body.foodId === undefined ? null : body.foodId,
          ],
        );
        if (!rows.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        return { item: rows[0] };
      });
    },
  );

  app.delete(
    "/coach/clients/:id/menu/items/:itemId",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req, reply) => {
      const { id, itemId } = req.params as { id: string; itemId: string };
      return withRls(req.auth!, async (c) => {
        const { rowCount } = await c.query(
          `DELETE FROM menu_items mi
           USING meals m, menus menu
           WHERE mi.id=$1 AND mi.meal_id=m.id AND m.menu_id=menu.id AND menu.client_id=$2`,
          [itemId, id],
        );
        if (!rowCount) {
          reply.code(404);
          return { error: "not_found" };
        }
        return { ok: true };
      });
    },
  );

  // M14 — coach custom food
  app.post(
    "/coach/foods",
    { preHandler: requireCoachPerm("can_edit_menus") },
    async (req) => {
      const body = z
        .object({
          name: z.string().min(1),
          kcalPer100g: z.number(),
          proteinPer100g: z.number().default(0),
          carbsPer100g: z.number().default(0),
          fatPer100g: z.number().default(0),
          unitName: z.string().default("גרם"),
          unitGrams: z.number().positive().default(1),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO foods (
             name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
             unit_name, unit_grams, owner_type, owner_user_id
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,'coach',$8) RETURNING *`,
          [
            body.name,
            body.kcalPer100g,
            body.proteinPer100g,
            body.carbsPer100g,
            body.fatPer100g,
            body.unitName,
            body.unitGrams,
            req.auth!.userId,
          ],
        );
        return { food: rows[0] };
      });
    },
  );

  // M15 — menu vs targets gap
  app.get("/coach/clients/:id/menu-gap", async (req, reply) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows: clients } = await c.query(
        `SELECT target_kcal, target_protein, target_carbs, target_fat FROM clients
         WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!clients.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      const t = clients[0];
      const { rows: totals } = await c.query(
        `SELECT COALESCE(SUM(mi.kcal),0)::float AS kcal,
                COALESCE(SUM(mi.protein),0)::float AS protein,
                COALESCE(SUM(mi.carbs),0)::float AS carbs,
                COALESCE(SUM(mi.fat),0)::float AS fat
         FROM menu_items mi
         JOIN meals meal ON meal.id = mi.meal_id
         JOIN menus m ON m.id = meal.menu_id
         WHERE m.client_id=$1 AND m.active AND m.deleted_at IS NULL`,
        [id],
      );
      const menu = totals[0] || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
      const targets = {
        kcal: Number(t.target_kcal),
        protein: Number(t.target_protein),
        carbs: Number(t.target_carbs),
        fat: Number(t.target_fat),
      };
      const gap = {
        kcal: Number(menu.kcal) - targets.kcal,
        protein: Number(menu.protein) - targets.protein,
        carbs: Number(menu.carbs) - targets.carbs,
        fat: Number(menu.fat) - targets.fat,
      };
      return { targets, menuDaily: menu, gap };
    });
  });

  // M9 — exercise alternatives
  app.post(
    "/coach/exercises/:id/alternatives",
    { preHandler: requireCoachPerm("can_edit_library") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = z.object({ alternativeId: z.string().uuid() }).parse(req.body);
      if (body.alternativeId === id) {
        reply.code(400);
        return { error: "same_exercise" };
      }
      return withRls(req.auth!, async (c) => {
        await c.query(
          `INSERT INTO exercise_alternatives (exercise_id, alternative_id)
           VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [id, body.alternativeId],
        );
        // bidirectional convenience
        await c.query(
          `INSERT INTO exercise_alternatives (exercise_id, alternative_id)
           VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [body.alternativeId, id],
        );
        return { ok: true };
      });
    },
  );

  app.delete(
    "/coach/exercises/:id/alternatives",
    { preHandler: requireCoachPerm("can_edit_library") },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ alternativeId: z.string().uuid() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        await c.query(
          `DELETE FROM exercise_alternatives
           WHERE (exercise_id=$1 AND alternative_id=$2)
              OR (exercise_id=$2 AND alternative_id=$1)`,
          [id, body.alternativeId],
        );
        return { ok: true };
      });
    },
  );

  // M6 — create / update exercise
  app.post(
    "/coach/exercises",
    { preHandler: requireCoachPerm("can_edit_library") },
    async (req) => {
      const body = z
        .object({
          code: z.string().optional(),
          nameHe: z.string().min(1),
          nameEn: z.string().optional(),
          muscleGroup: z.string().optional(),
          equipment: z.string().optional(),
          instructions: z.string().optional(),
          animKey: z.string().optional(),
          bodyweight: z.boolean().default(false),
          defaultWeight: z.number().optional(),
          defaultSets: z.number().int().optional(),
          defaultReps: z.string().optional(),
          defaultRestSec: z.number().int().optional(),
          mediaStartKey: z.string().optional(),
          mediaPeakKey: z.string().optional(),
          credit: z.string().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO exercises (
             code, name_he, name_en, muscle_group, equipment, instructions, anim_key,
             bodyweight, default_weight, default_sets, default_reps, default_rest_sec,
             media_start_key, media_peak_key, credit, active
           ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,true)
           RETURNING *`,
          [
            body.code ?? null,
            body.nameHe,
            body.nameEn ?? null,
            body.muscleGroup ?? "כללי",
            body.equipment ?? null,
            JSON.stringify(body.instructions ? [body.instructions] : []),
            body.animKey ?? null,
            body.bodyweight,
            body.defaultWeight ?? null,
            body.defaultSets ?? 3,
            body.defaultReps ?? "10",
            body.defaultRestSec ?? 60,
            body.mediaStartKey ?? null,
            body.mediaPeakKey ?? null,
            body.credit ?? null,
          ],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "exercise.create",
          entityType: "exercise",
          entityId: rows[0].id,
        });
        return { exercise: rows[0] };
      });
    },
  );

  app.patch(
    "/coach/exercises/:id",
    { preHandler: requireCoachPerm("can_edit_library") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          nameHe: z.string().optional(),
          nameEn: z.string().optional(),
          muscleGroup: z.string().optional(),
          equipment: z.string().optional(),
          instructions: z.string().optional(),
          animKey: z.string().optional(),
          bodyweight: z.boolean().optional(),
          defaultWeight: z.number().nullable().optional(),
          defaultSets: z.number().int().optional(),
          defaultReps: z.string().optional(),
          defaultRestSec: z.number().int().optional(),
          mediaStartKey: z.string().nullable().optional(),
          mediaPeakKey: z.string().nullable().optional(),
          active: z.boolean().optional(),
          credit: z.string().nullable().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE exercises SET
             name_he = COALESCE($2, name_he),
             name_en = COALESCE($3, name_en),
             muscle_group = COALESCE($4, muscle_group),
             equipment = COALESCE($5, equipment),
             instructions = COALESCE($6, instructions),
             anim_key = COALESCE($7, anim_key),
             bodyweight = COALESCE($8, bodyweight),
             default_weight = COALESCE($9, default_weight),
             default_sets = COALESCE($10, default_sets),
             default_reps = COALESCE($11, default_reps),
             default_rest_sec = COALESCE($12, default_rest_sec),
             media_start_key = COALESCE($13, media_start_key),
             media_peak_key = COALESCE($14, media_peak_key),
             active = COALESCE($15, active),
             credit = COALESCE($16, credit)
           WHERE id=$1 RETURNING *`,
          [
            id,
            body.nameHe ?? null,
            body.nameEn ?? null,
            body.muscleGroup ?? null,
            body.equipment ?? null,
            body.instructions ?? null,
            body.animKey ?? null,
            body.bodyweight ?? null,
            body.defaultWeight === undefined ? null : body.defaultWeight,
            body.defaultSets ?? null,
            body.defaultReps ?? null,
            body.defaultRestSec ?? null,
            body.mediaStartKey === undefined ? null : body.mediaStartKey,
            body.mediaPeakKey === undefined ? null : body.mediaPeakKey,
            body.active ?? null,
            body.credit === undefined ? null : body.credit,
          ],
        );
        if (!rows.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        return { exercise: rows[0] };
      });
    },
  );

  // M25 — create class slot series + cancel occurrence
  app.post(
    "/coach/class-slots",
    { preHandler: requireCoachPerm("can_manage_classes") },
    async (req) => {
      const body = z
        .object({
          dow: z.number().int().min(0).max(6),
          startsAt: z.string().regex(/^\d{1,2}:\d{2}(:\d{2})?$/),
          classType: z.string().min(1),
          coachName: z.string().min(1),
          capacity: z.number().int().min(1).max(12).default(12),
          cancelCutoffMinutes: z.number().int().min(0).max(24 * 60).optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO class_slots (dow, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes, active)
           VALUES ($1,$2::time,$3,$4,$5,COALESCE($6,60),true) RETURNING *`,
          [
            body.dow,
            body.startsAt,
            body.classType,
            body.coachName,
            body.capacity,
            body.cancelCutoffMinutes ?? null,
          ],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "class_slot.create",
          entityType: "class_slot",
          entityId: rows[0].id,
        });
        return { slot: rows[0] };
      });
    },
  );

  app.post(
    "/coach/classes/:id/cancel",
    { preHandler: requireCoachPerm("can_manage_classes") },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE classes SET cancelled=true WHERE id=$1 AND deleted_at IS NULL RETURNING *`,
          [id],
        );
        if (!rows.length) {
          reply.code(404);
          return { error: "not_found" };
        }
        await c.query(
          `UPDATE bookings SET status='cancelled', cancelled_at=now()
           WHERE class_id=$1 AND status IN ('confirmed','waitlist') AND deleted_at IS NULL`,
          [id],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "class.cancel",
          entityType: "class",
          entityId: id,
        });
        return { class: rows[0], ok: true };
      });
    },
  );
}
