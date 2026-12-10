import type { DbClient } from "../db/pool.js";

const MAPM: Array<[RegExp, string]> = [
  [/chest|pec/i, "חזה"],
  [/lat|back|trap|rhomb/i, "גב"],
  [/shoulder|delt/i, "כתפיים"],
  [/bicep|brachialis/i, "יד קדמית"],
  [/tricep/i, "יד אחורית"],
  [/glute/i, "ישבן"],
  [/calf|calves|soleus|gastroc/i, "שוקיים"],
  [/quad|hamstring|thigh|leg|adductor|abductor/i, "רגליים"],
  [/abs|abdom|core|oblique|waist/i, "בטן"],
];
const MAPE: Array<[RegExp, string]> = [
  [/barbell|ez.?bar|smith/i, "מוט"],
  [/dumbbell|kettlebell/i, "משקולות"],
  [/cable|band/i, "כבל"],
  [/machine|lever|sled|plate loaded|selector/i, "מכונה"],
  [/body|none|weight/i, "משקל גוף"],
];

function pick(map: Array<[RegExp, string]>, txt: string, def: string) {
  for (const [r, l] of map) if (r.test(txt)) return l;
  return def;
}

export type RepDbExercise = Record<string, unknown>;

export function normalizeRepDbExercise(ex: RepDbExercise, index: number) {
  const id = ex.id !== undefined ? String(ex.id) : String(index);
  const nameEn = String(ex.name_en || ex.name || id);
  const nameHe = String(ex.name_he || nameEn);
  const mtxt = [
    ex.body_part,
    ex.primary_muscles,
    ex.primaryMuscles,
    ex.target,
    nameEn,
  ]
    .flat()
    .filter(Boolean)
    .join(" ");
  const etxt = [ex.equipment].flat().filter(Boolean).join(" ");
  let how = ex.instructions_en || ex.instructions || [];
  if (typeof how === "string") {
    how = how
      .split(/\n|(?<=\.)\s+/)
      .map((s: string) => s.trim())
      .filter(Boolean);
  }
  const bw =
    !!ex.is_bodyweight ||
    /body only|bodyweight|body weight|none/i.test(etxt);
  const images = ex.images as
    | string[]
    | { flat?: { start?: string; peak?: string; main?: string; end?: string }; [k: string]: unknown }
    | undefined;
  let startPath: string | null = null;
  let peakPath: string | null = null;
  if (images && !Array.isArray(images)) {
    const g =
      (images.flat as { start?: string; peak?: string; main?: string; end?: string }) ||
      (images[Object.keys(images)[0]] as {
        start?: string;
        peak?: string;
        main?: string;
        end?: string;
      }) ||
      {};
    startPath = g.start || g.main || null;
    peakPath = g.peak || g.end || startPath;
  } else if (Array.isArray(images)) {
    startPath = images[0] || null;
    peakPath = images[1] || images[0] || null;
  }
  return {
    code: `repdb-${id}`,
    name_he: nameHe,
    name_en: nameEn,
    muscle_group: pick(MAPM, mtxt, "בטן"),
    equipment: pick(MAPE, etxt, "משקל גוף"),
    instructions: how as string[],
    bodyweight: bw,
    startPath,
    peakPath,
    source: "RepDB",
    credit: "Exercise data by RepDB (repdb.co)",
  };
}

/** Minimal CSV parser (handles quoted fields). */
export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return { headers: [], rows: [] };
  const split = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if ((ch === "," || ch === "\t") && !q) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const headers = split(lines[0]).map((h) => h.toLowerCase());
  const rows = lines.slice(1).map((line) => {
    const cols = split(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? "";
    });
    return row;
  });
  return { headers, rows };
}

/**
 * Program CSV columns (documented in docs/import-formats.md):
 * day_label, exercise_code OR exercise_name_he, sets, reps, rest_sec, prescribed_weight
 */
export async function importProgramCsv(
  c: DbClient,
  opts: { clientId: string; name: string; csv: string; actorUserId: string },
) {
  const { rows } = parseCsv(opts.csv);
  if (!rows.length) throw Object.assign(new Error("קובץ ריק"), { statusCode: 400 });

  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const day = r.day_label || r.day || "יום 1";
    const list = byDay.get(day) ?? [];
    list.push(r);
    byDay.set(day, list);
  }

  const created: string[] = [];
  let sort = 0;
  for (const [day, dayRows] of byDay) {
    const { rows: prows } = await c.query(
      `INSERT INTO programs (client_id, name, day_label, sort_order, status)
       VALUES ($1,$2,$3,$4,'todo') RETURNING id`,
      [opts.clientId, opts.name || day, day, sort++],
    );
    const programId = prows[0].id as string;
    created.push(programId);
    let i = 0;
    for (const r of dayRows) {
      let exerciseId: string | null = null;
      if (r.exercise_code) {
        const { rows: ex } = await c.query(
          `SELECT id FROM exercises WHERE code=$1 AND deleted_at IS NULL`,
          [r.exercise_code],
        );
        exerciseId = ex[0]?.id ?? null;
      }
      if (!exerciseId && (r.exercise_name_he || r.exercise_name)) {
        const { rows: ex } = await c.query(
          `SELECT id FROM exercises WHERE name_he=$1 AND deleted_at IS NULL LIMIT 1`,
          [r.exercise_name_he || r.exercise_name],
        );
        exerciseId = ex[0]?.id ?? null;
      }
      if (!exerciseId) continue;
      await c.query(
        `INSERT INTO program_exercises (program_id, exercise_id, sort_order, sets, reps, rest_sec, prescribed_weight)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          programId,
          exerciseId,
          i++,
          parseInt(r.sets || "3", 10) || 3,
          r.reps || "10",
          parseInt(r.rest_sec || r.rest || "60", 10) || 60,
          r.prescribed_weight ? Number(r.prescribed_weight) : null,
        ],
      );
    }
  }
  return { programIds: created, rows: rows.length };
}

/**
 * Menu CSV columns:
 * meal_name, meal_time, item_name, qty_g, kcal, protein, carbs, fat, alt_name, alt_qty_g, alt_kcal, alt_protein, alt_carbs, alt_fat
 * One row per menu item; optional alt_* columns for a single alternative (repeat rows for more alts with same meal/item).
 */
export async function importMenuCsv(
  c: DbClient,
  opts: { clientId: string; name?: string; csv: string },
) {
  const { rows } = parseCsv(opts.csv);
  if (!rows.length) throw Object.assign(new Error("קובץ ריק"), { statusCode: 400 });

  await c.query(`UPDATE menus SET active=false WHERE client_id=$1`, [opts.clientId]);
  const { rows: mrows } = await c.query(
    `INSERT INTO menus (client_id, name, active) VALUES ($1,$2,true) RETURNING id`,
    [opts.clientId, opts.name || "תפריט מיובא"],
  );
  const menuId = mrows[0].id as string;

  const meals = new Map<string, string>();
  const items = new Map<string, string>();
  let mealOrder = 0;
  let itemOrder = 0;

  for (const r of rows) {
    const mealName = r.meal_name || r.meal || "ארוחה";
    const mealKey = mealName;
    if (!meals.has(mealKey)) {
      const { rows: mealRows } = await c.query(
        `INSERT INTO meals (menu_id, name, meal_time, sort_order) VALUES ($1,$2,$3,$4) RETURNING id`,
        [menuId, mealName, r.meal_time || null, mealOrder++],
      );
      meals.set(mealKey, mealRows[0].id);
      itemOrder = 0;
    }
    const mealId = meals.get(mealKey)!;
    const itemName = r.item_name || r.food_name || r.name;
    if (!itemName) continue;
    const itemKey = `${mealKey}::${itemName}`;
    let itemId = items.get(itemKey);
    if (!itemId) {
      const { rows: irows } = await c.query(
        `INSERT INTO menu_items (meal_id, name, qty_g, kcal, protein, carbs, fat, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [
          mealId,
          itemName,
          Number(r.qty_g || 100),
          Number(r.kcal || 0),
          Number(r.protein || 0),
          Number(r.carbs || 0),
          Number(r.fat || 0),
          itemOrder++,
        ],
      );
      itemId = String(irows[0].id);
      items.set(itemKey, itemId);
    }
    if (r.alt_name && itemId) {
      await c.query(
        `INSERT INTO menu_item_alternatives (menu_item_id, name, qty_g, kcal, protein, carbs, fat, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,0)`,
        [
          itemId,
          r.alt_name,
          Number(r.alt_qty_g || r.qty_g || 100),
          Number(r.alt_kcal || 0),
          Number(r.alt_protein || 0),
          Number(r.alt_carbs || 0),
          Number(r.alt_fat || 0),
        ],
      );
    }
  }
  return { menuId, meals: meals.size, items: items.size };
}
