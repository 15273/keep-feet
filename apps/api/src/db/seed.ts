import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import { adminPool, ensureAppRoleGrants } from "./pool.js";
import { HEALTH_DECLARATION_TEXT } from "@avivfit/shared";

const here = dirname(fileURLToPath(import.meta.url));

type Seed = {
  exercises: Array<{
    code: string;
    name_he: string;
    name_en: string;
    muscle: string;
    equipment: string;
    anim: string;
    weight: number;
    sets: number;
    reps: string;
    rest: number;
    hist: number[];
    how: string[];
    bodyweight?: boolean;
    primary_muscles?: string[];
    secondary_muscles?: string[];
    category?: string;
    oed_id?: string;
    source?: string;
    credit?: string;
  }>;
  foods: Array<{
    name: string;
    kcal: number;
    p: number;
    c: number;
    fat: number;
    unit_name?: string;
    unit_grams?: number;
  }>;
  meals: Array<{
    n: string;
    t: string;
    items: Array<{
      n: string;
      k: number;
      p: number;
      c: number;
      f: number;
      alts?: Array<{ n: string; k: number; p: number; c: number; f: number }>;
    }>;
  }>;
  prog: {
    weight: { vals: number[]; labs: string[] };
    steps: { vals: number[] };
    girth: { measures: Record<string, number[]>; labs: string[] };
  };
  templates: Array<{ code: string; name: string; exs: Array<[string, number, string, number]> }>;
  plans: Array<Record<string, unknown>>;
  products: Array<Record<string, unknown>>;
  clients: Array<Record<string, unknown>>;
  staff: Array<{ name: string; email: string; role: string; phone: string }>;
};

function monthDates(count: number, end = new Date()): string[] {
  const out: string[] = [];
  const d = new Date(end);
  d.setDate(1);
  for (let i = count - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setMonth(d.getMonth() - i);
    out.push(x.toISOString().slice(0, 10));
  }
  return out;
}

async function seed() {
  const raw = await readFile(join(here, "seed-data.json"), "utf8");
  const data = JSON.parse(raw) as Seed;
  const c = await adminPool.connect();
  try {
    await ensureAppRoleGrants(c);
    const existing = await c.query(`SELECT 1 FROM users WHERE email = 'admin@avivfit.local'`);
    if (existing.rowCount) {
      // Idempotent library backfill for already-seeded databases (muscles + OED expansion)
      let updated = 0;
      let inserted = 0;
      for (const e of data.exercises) {
        const credit = e.credit || "Open Exercises Dataset by Laurent Wu, CC BY 4.0";
        const source = e.source || "oed";
        const mediaKey = e.oed_id ? `exercises/oed/${e.oed_id}.webp` : null;
        const r = await c.query(
          `UPDATE exercises
           SET name_he = $2,
               name_en = $3,
               muscle_group = $4,
               equipment = $5,
               instructions = $6::jsonb,
               anim_key = $7,
               default_sets = $8,
               default_reps = $9,
               default_rest_sec = $10,
               default_weight = $11,
               bodyweight = $12,
               primary_muscles = $13::jsonb,
               secondary_muscles = $14::jsonb,
               category = COALESCE($15, category),
               oed_id = COALESCE($16, oed_id),
               media_webp_key = COALESCE($17, media_webp_key),
               source = $18,
               credit = $19,
               active = true,
               updated_at = now()
           WHERE code = $1`,
          [
            e.code,
            e.name_he,
            e.name_en,
            e.muscle,
            e.equipment,
            JSON.stringify(e.how ?? []),
            e.anim,
            e.sets,
            e.reps,
            e.rest,
            e.weight,
            !!e.bodyweight,
            JSON.stringify(e.primary_muscles ?? []),
            JSON.stringify(e.secondary_muscles ?? []),
            e.category ?? "strength",
            e.oed_id ?? null,
            mediaKey,
            source,
            credit,
          ],
        );
        if ((r.rowCount ?? 0) > 0) {
          updated += r.rowCount ?? 0;
          continue;
        }
        await c.query(
          `INSERT INTO exercises (
            code, name_he, name_en, muscle_group, equipment, instructions, anim_key,
            default_sets, default_reps, default_rest_sec, default_weight, bodyweight,
            source, credit, active, primary_muscles, secondary_muscles, category, oed_id, media_webp_key
          ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,true,$15::jsonb,$16::jsonb,$17,$18,$19)`,
          [
            e.code,
            e.name_he,
            e.name_en,
            e.muscle,
            e.equipment,
            JSON.stringify(e.how ?? []),
            e.anim,
            e.sets,
            e.reps,
            e.rest,
            e.weight,
            !!e.bodyweight,
            source,
            credit,
            JSON.stringify(e.primary_muscles ?? []),
            JSON.stringify(e.secondary_muscles ?? []),
            e.category ?? "strength",
            e.oed_id ?? null,
            mediaKey,
          ],
        );
        inserted++;
      }
      console.log(
        `seed already applied; exercise library upsert updated=${updated} inserted=${inserted}`,
      );
      return;
    }

    await c.query("BEGIN");

    // Staff
    const staffIds: Record<string, string> = {};
    for (const s of data.staff) {
      const { rows } = await c.query(
        `INSERT INTO users (name, phone, email, role, status)
         VALUES ($1,$2,$3,$4,'active') RETURNING id`,
        [s.name, s.phone, s.email, s.role],
      );
      staffIds[s.role] = rows[0].id;
    }
    const coachId = staffIds.coach;
    const adminId = staffIds.admin;

    // Plans
    const planIds: Record<string, string> = {};
    for (const p of data.plans) {
      const { rows } = await c.query(
        `INSERT INTO plans (code, name, price_ils, kind, months, entries, valid_days,
          limit_per_day, limit_per_week, limit_per_month, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true) RETURNING id`,
        [
          p.code,
          p.name,
          p.price,
          p.kind === "card" ? "punch" : p.kind,
          p.months ?? null,
          p.entries ?? null,
          p.valid ?? null,
          p.perDay ?? 1,
          p.perWeek ?? 0,
          p.perMonth ?? 0,
        ],
      );
      planIds[String(p.code)] = rows[0].id;
    }

    // Products
    for (const p of data.products) {
      await c.query(
        `INSERT INTO products (code, name, description, price_ils, stock, active)
         VALUES ($1,$2,$3,$4,$5,true)`,
        [p.code, p.name, p.desc ?? "", p.price, p.stock],
      );
    }

    // Exercises + same-muscle alternatives later
    const exIds: Record<string, string> = {};
    for (const e of data.exercises) {
      const credit = e.credit || "Open Exercises Dataset by Laurent Wu, CC BY 4.0";
      const source = e.source || "oed";
      const mediaKey = e.oed_id ? `exercises/oed/${e.oed_id}.webp` : null;
      const { rows } = await c.query(
        `INSERT INTO exercises (
          code, name_he, name_en, muscle_group, equipment, instructions, anim_key,
          default_sets, default_reps, default_rest_sec, default_weight, bodyweight,
          source, credit, active, primary_muscles, secondary_muscles, category, oed_id, media_webp_key
        ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,true,$15::jsonb,$16::jsonb,$17,$18,$19)
        RETURNING id`,
        [
          e.code,
          e.name_he,
          e.name_en,
          e.muscle,
          e.equipment,
          JSON.stringify(e.how ?? []),
          e.anim,
          e.sets,
          e.reps,
          e.rest,
          e.weight,
          !!e.bodyweight,
          source,
          credit,
          JSON.stringify(e.primary_muscles ?? []),
          JSON.stringify(e.secondary_muscles ?? []),
          e.category ?? "strength",
          e.oed_id ?? null,
          mediaKey,
        ],
      );
      exIds[e.code] = rows[0].id;
    }

    // Alternatives: same muscle group (up to 3 peers)
    const byMuscle = new Map<string, string[]>();
    for (const e of data.exercises) {
      const list = byMuscle.get(e.muscle) ?? [];
      list.push(e.code);
      byMuscle.set(e.muscle, list);
    }
    for (const [, codes] of byMuscle) {
      for (const code of codes) {
        for (const alt of codes.filter((x) => x !== code).slice(0, 3)) {
          await c.query(
            `INSERT INTO exercise_alternatives (exercise_id, alternative_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
            [exIds[code], exIds[alt]],
          );
        }
      }
    }

    // Templates
    const tplIds: Record<string, string> = {};
    for (const t of data.templates) {
      const { rows } = await c.query(
        `INSERT INTO workout_templates (code, name, created_by) VALUES ($1,$2,$3) RETURNING id`,
        [t.code, t.name, coachId],
      );
      tplIds[t.code] = rows[0].id;
      t.exs.forEach(async () => undefined);
      for (let i = 0; i < t.exs.length; i++) {
        const [exCode, sets, reps, rest] = t.exs[i];
        await c.query(
          `INSERT INTO workout_template_exercises (template_id, exercise_id, sort_order, sets, reps, rest_sec)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [tplIds[t.code], exIds[exCode], i, sets, reps, rest],
        );
      }
    }

    // Foods
    const foodIds: Record<string, string> = {};
    for (const f of data.foods) {
      const { rows } = await c.query(
        `INSERT INTO foods (name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit_name, unit_grams, source, owner_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'prototype','central') RETURNING id`,
        [f.name, f.kcal, f.p, f.c, f.fat, f.unit_name ?? "גרם", f.unit_grams ?? 1],
      );
      foodIds[f.name] = rows[0].id;
    }

    // Class slots (Sun-Fri mornings/evenings) like prototype
    const slots: Array<{ dow: number; time: string; cap: number }> = [];
    for (const [t, cap] of [
      ["08:00", 10],
      ["09:00", 10],
      ["10:00", 10],
      ["17:00", 12],
      ["18:00", 12],
    ] as const) {
      for (let dow = 0; dow <= 4; dow++) slots.push({ dow, time: t, cap });
    }
    slots.push({ dow: 5, time: "08:00", cap: 10 }, { dow: 5, time: "09:00", cap: 10 });
    for (const s of slots) {
      await c.query(
        `INSERT INTO class_slots (dow, starts_at, class_type, coach_name, capacity)
         VALUES ($1,$2,'פונקציונלי / כוח','אביב חכמון',$3)`,
        [s.dow, s.time, s.cap],
      );
    }

    // Clients
    const clientIds: Record<string, string> = {};
    const userIds: Record<string, string> = {};
    const dayLabels = ["היום · ג׳", "ה׳", "ו׳", "א׳"];

    for (const cl of data.clients) {
      const { rows: urows } = await c.query(
        `INSERT INTO users (name, phone, email, role, status)
         VALUES ($1,$2,$3,'client','active') RETURNING id`,
        [cl.name, cl.phone, cl.email],
      );
      const userId = urows[0].id as string;
      userIds[String(cl.code)] = userId;

      const targetK = Number(cl.target_kcal ?? 2200);
      const { rows: crows } = await c.query(
        `INSERT INTO clients (
          user_id, coach_id, age, height_cm, target_kcal, target_protein, target_carbs, target_fat,
          client_type, notes, onboarding_completed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'gym','', now()) RETURNING id`,
        [
          userId,
          coachId,
          28,
          175,
          targetK,
          Math.round((targetK * 0.28) / 4),
          Math.round((targetK * 0.42) / 4),
          Math.round((targetK * 0.3) / 9),
        ],
      );
      const clientId = crows[0].id as string;
      clientIds[String(cl.code)] = clientId;

      const planCode = String(cl.plan);
      const planId = planIds[planCode];
      const ends = planCode === "p4" ? "2026-12-05" : "2027-03-08";
      await c.query(
        `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
         VALUES ($1,$2,CURRENT_DATE - 30, $3, $4, $5)`,
        [
          clientId,
          planId,
          ends,
          cl.entries ?? null,
          ends < "2026-12-10" ? "expired" : "active",
        ],
      );

      // Invite (accepted)
      const code = String(cl.code).toUpperCase() + randomBytes(2).toString("hex").toUpperCase();
      const token = randomBytes(16).toString("hex");
      await c.query(
        `INSERT INTO invites (client_id, code, token, expires_at, status, invited_by)
         VALUES ($1,$2,$3, now() + interval '30 days', 'accepted', $4)`,
        [clientId, code, token, coachId],
      );

      if (cl.live) {
        // Health declaration for live client left incomplete so onboarding UI can be demoed via invite flow;
        // seeded as done for login-ready client.
        await c.query(
          `INSERT INTO health_declarations (
            client_id, answers, signed_at, text_version, declaration_text, signature_data,
            consent_medical, consent_terms
          ) VALUES ($1,$2::jsonb, now(), '2026-12-10-v1', $3, $4, true, true)`,
          [clientId, JSON.stringify({ q1: "לא", q2: "לא" }), HEALTH_DECLARATION_TEXT, "data:sig:demo"],
        );

        // Program from templates
        for (let i = 0; i < data.templates.length; i++) {
          const t = data.templates[i];
          const { rows: prows } = await c.query(
            `INSERT INTO programs (client_id, template_id, name, day_label, sort_order, status)
             VALUES ($1,$2,$3,$4,$5,'todo') RETURNING id`,
            [clientId, tplIds[t.code], t.name, dayLabels[i] ?? `יום ${i + 1}`, i],
          );
          const programId = prows[0].id;
          for (let j = 0; j < t.exs.length; j++) {
            const [exCode, sets, reps, rest] = t.exs[j];
            const ex = data.exercises.find((e) => e.code === exCode)!;
            await c.query(
              `INSERT INTO program_exercises (program_id, exercise_id, sort_order, sets, reps, rest_sec, prescribed_weight)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [programId, exIds[exCode], j, sets, reps, rest, ex.weight],
            );
          }
        }

        // Menu
        const { rows: mrows } = await c.query(
          `INSERT INTO menus (client_id, name, active) VALUES ($1,'תפריט יומי',true) RETURNING id`,
          [clientId],
        );
        const menuId = mrows[0].id;
        let mealOrder = 0;
        for (const meal of data.meals) {
          const { rows: mealRows } = await c.query(
            `INSERT INTO meals (menu_id, name, meal_time, sort_order) VALUES ($1,$2,$3,$4) RETURNING id`,
            [menuId, meal.n, meal.t, mealOrder++],
          );
          const mealId = mealRows[0].id;
          let itemOrder = 0;
          for (const item of meal.items) {
            const { rows: irows } = await c.query(
              `INSERT INTO menu_items (meal_id, name, qty_g, kcal, protein, carbs, fat, sort_order)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
              [mealId, item.n, 100, item.k, item.p, item.c, item.f, itemOrder++],
            );
            const itemId = irows[0].id;
            if (item.alts) {
              let a = 0;
              for (const alt of item.alts) {
                await c.query(
                  `INSERT INTO menu_item_alternatives (menu_item_id, name, qty_g, kcal, protein, carbs, fat, sort_order)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
                  [itemId, alt.n, 100, alt.k, alt.p, alt.c, alt.f, a++],
                );
              }
            }
          }
        }

        // Recalculate live client targets from menu
        const tot = data.meals
          .flatMap((m) => m.items)
          .reduce(
            (s, i) => ({
              k: s.k + (i.alts ? i.alts[0].k : i.k),
              p: s.p + (i.alts ? i.alts[0].p : i.p),
              c: s.c + (i.alts ? i.alts[0].c : i.c),
              f: s.f + (i.alts ? i.alts[0].f : i.f),
            }),
            { k: 0, p: 0, c: 0, f: 0 },
          );
        await c.query(
          `UPDATE clients SET target_kcal=$2, target_protein=$3, target_carbs=$4, target_fat=$5 WHERE id=$1`,
          [clientId, Math.round(tot.k), Math.round(tot.p), Math.round(tot.c), Math.round(tot.f)],
        );

        // Weight history
        const wDates = monthDates(data.prog.weight.vals.length);
        for (let i = 0; i < data.prog.weight.vals.length; i++) {
          await c.query(
            `INSERT INTO measurements (client_id, logged_on, mtype, value, unit, source)
             VALUES ($1,$2,'weight',$3,'kg','manual')`,
            [clientId, wDates[i], data.prog.weight.vals[i]],
          );
        }
        // Girths
        for (const [area, vals] of Object.entries(data.prog.girth.measures)) {
          const gDates = monthDates(vals.length);
          for (let i = 0; i < vals.length; i++) {
            await c.query(
              `INSERT INTO measurements (client_id, logged_on, mtype, area, value, unit, source)
               VALUES ($1,$2,'girth',$3,$4,'cm','manual')`,
              [clientId, gDates[i], area, vals[i]],
            );
          }
        }
        // Steps last 7 days
        for (let i = 0; i < data.prog.steps.vals.length; i++) {
          const d = new Date();
          d.setDate(d.getDate() - (data.prog.steps.vals.length - 1 - i));
          await c.query(
            `INSERT INTO measurements (client_id, logged_on, mtype, value, unit, source)
             VALUES ($1,$2,'steps',$3,'steps','manual')`,
            [clientId, d.toISOString().slice(0, 10), data.prog.steps.vals[i]],
          );
        }
      } else {
        // Minimal program + targets for other demo clients
        const t = data.templates[0];
        const { rows: prows } = await c.query(
          `INSERT INTO programs (client_id, template_id, name, day_label, sort_order, status)
           VALUES ($1,$2,$3,'היום',0,'todo') RETURNING id`,
          [clientId, tplIds[t.code], t.name],
        );
        for (let j = 0; j < t.exs.length; j++) {
          const [exCode, sets, reps, rest] = t.exs[j];
          await c.query(
            `INSERT INTO program_exercises (program_id, exercise_id, sort_order, sets, reps, rest_sec, prescribed_weight)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [prows[0].id, exIds[exCode], j, sets, reps, rest, data.exercises.find((e) => e.code === exCode)!.weight],
          );
        }
      }
    }

    // Seed coach notifications (mirror prototype)
    const notifs = [
      ["workout", "סיימה אימון B · גב ויד קדמית · 16 סטים · 5,420 ק״ג", "c1"],
      ["alert", "חרג מיעד הקלוריות היומי ב-380 קלוריות", "c4"],
      ["meal", "סימנה את כל הארוחות להיום · 1,790 קק״ל מתוך 1,800", "c3"],
      ["buy", "רכשה כרטיסיית 10 כניסות · ₪750", "c3"],
      ["cancel", "ביטל הרשמה לשיעור 18:00 של יום ד׳", "c2"],
      ["weight", "עדכנה משקל: 61.4 ק״ג", "c6"],
    ] as const;
    for (const [ty, body, code] of notifs) {
      await c.query(
        `INSERT INTO notifications (recipient_user_id, client_id, ntype, body, read_at)
         VALUES ($1,$2,$3,$4, now() - interval '1 day')`,
        [coachId, clientIds[code], ty, body],
      );
    }
    // Two unread
    await c.query(
      `UPDATE notifications SET read_at = NULL
       WHERE id IN (SELECT id FROM notifications ORDER BY created_at DESC LIMIT 2)`,
    );

    // Unassigned client (for RLS coach isolation tests) — different coach not used; no coach
    const { rows: orphanU } = await c.query(
      `INSERT INTO users (name, phone, email, role, status)
       VALUES ('אורפן בדיקה','050-9999999','orphan@avivfit.local','client','active') RETURNING id`,
    );
    await c.query(
      `INSERT INTO clients (user_id, coach_id, target_kcal, target_protein, target_carbs, target_fat, client_type, onboarding_completed_at)
       VALUES ($1, NULL, 2000, 140, 200, 60, 'gym', now())`,
      [orphanU[0].id],
    );

    // Coach permissions + gym settings defaults
    await c.query(
      `INSERT INTO coach_permissions (coach_user_id) VALUES ($1)
       ON CONFLICT (coach_user_id) DO NOTHING`,
      [coachId],
    );
    await c.query(
      `INSERT INTO gym_settings (id, cancel_cutoff_minutes) VALUES (1, 60)
       ON CONFLICT (id) DO UPDATE SET cancel_cutoff_minutes = EXCLUDED.cancel_cutoff_minutes`,
    );

    // Materialise next 14 days of classes + a sample booking for live client
    const liveClientId = clientIds["c0"];
    if (liveClientId) {
      const { rows: slotRows } = await c.query(
        `SELECT id, dow, starts_at, class_type, coach_name, capacity, cancel_cutoff_minutes
         FROM class_slots WHERE active`,
      );
      for (let offset = 0; offset < 14; offset++) {
        const d = new Date();
        d.setUTCHours(12, 0, 0, 0);
        d.setUTCDate(d.getUTCDate() + offset);
        const iso = d.toISOString().slice(0, 10);
        const dow = d.getUTCDay();
        for (const slot of slotRows) {
          if (Number(slot.dow) !== dow) continue;
          await c.query(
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
              slot.cancel_cutoff_minutes ?? 60,
            ],
          );
        }
      }
      const { rows: sampleClass } = await c.query(
        `SELECT id FROM classes
         WHERE class_date >= CURRENT_DATE AND starts_at = '17:00' AND cancelled=false
         ORDER BY class_date LIMIT 1`,
      );
      if (sampleClass[0]) {
        await c.query(
          `INSERT INTO bookings (class_id, client_id, status)
           VALUES ($1,$2,'confirmed') ON CONFLICT (class_id, client_id) DO NOTHING`,
          [sampleClass[0].id, liveClientId],
        );
      }
    }

    await c.query("COMMIT");
    console.log("seed complete");
    console.log("logins (email OTP):");
    console.log("  admin@avivfit.local / coach@avivfit.local / client@avivfit.local");
    console.log("  (OTP appears in Mailpit http://localhost:8025)");
    void adminId;
    void createHash;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
    await adminPool.end();
  }
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
