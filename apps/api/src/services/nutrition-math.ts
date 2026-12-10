/** Compute macros from per-100g food values × grams (or servings × unit grams). */

export type FoodMacrosPer100 = {
  kcal_per_100g: number | string;
  protein_per_100g?: number | string | null;
  carbs_per_100g?: number | string | null;
  fat_per_100g?: number | string | null;
  fiber_per_100g?: number | string | null;
  sugar_per_100g?: number | string | null;
  sodium_mg_per_100g?: number | string | null;
  unit_grams?: number | string | null;
  servings?: unknown;
};

export type ComputedMacros = {
  qtyG: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodiumMg: number;
};

function n(v: number | string | null | undefined, fallback = 0): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

export function resolveQtyGrams(
  food: FoodMacrosPer100,
  opts: { qtyG?: number; servings?: number; servingName?: string },
): number {
  if (opts.qtyG != null && opts.qtyG > 0) return opts.qtyG;
  const servingsCount = opts.servings != null && opts.servings > 0 ? opts.servings : 1;
  const list = Array.isArray(food.servings) ? (food.servings as Array<{ name?: string; grams?: number }>) : [];
  if (opts.servingName) {
    const match = list.find((s) => String(s.name || "") === opts.servingName);
    if (match?.grams && Number(match.grams) > 0) return Number(match.grams) * servingsCount;
  }
  if (list[0]?.grams && Number(list[0].grams) > 0) return Number(list[0].grams) * servingsCount;
  const unit = n(food.unit_grams, 1);
  return unit > 0 ? unit * servingsCount : 100 * servingsCount;
}

/** Scale per-100g nutrients by qty grams. */
export function macrosFromFood(food: FoodMacrosPer100, qtyG: number): ComputedMacros {
  const g = Math.max(0, qtyG);
  const factor = g / 100;
  return {
    qtyG: round2(g),
    kcal: round2(n(food.kcal_per_100g) * factor),
    protein: round2(n(food.protein_per_100g) * factor),
    carbs: round2(n(food.carbs_per_100g) * factor),
    fat: round2(n(food.fat_per_100g) * factor),
    fiber: round2(n(food.fiber_per_100g) * factor),
    sugar: round2(n(food.sugar_per_100g) * factor),
    sodiumMg: round2(n(food.sodium_mg_per_100g) * factor),
  };
}

export type DayTotals = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodiumMg: number;
};

export function emptyTotals(): DayTotals {
  return { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodiumMg: 0 };
}

export function addLogToTotals(
  t: DayTotals,
  row: {
    kcal?: number | string;
    protein?: number | string;
    carbs?: number | string;
    fat?: number | string;
    fiber?: number | string;
    sugar?: number | string;
    sodium_mg?: number | string;
  },
): DayTotals {
  return {
    kcal: round2(t.kcal + n(row.kcal)),
    protein: round2(t.protein + n(row.protein)),
    carbs: round2(t.carbs + n(row.carbs)),
    fat: round2(t.fat + n(row.fat)),
    fiber: round2(t.fiber + n(row.fiber)),
    sugar: round2(t.sugar + n(row.sugar)),
    sodiumMg: round2(t.sodiumMg + n(row.sodium_mg)),
  };
}

export function remainingVsTargets(
  totals: DayTotals,
  targets: { kcal: number; protein: number; carbs: number; fat: number },
) {
  return {
    kcal: round2(targets.kcal - totals.kcal),
    protein: round2(targets.protein - totals.protein),
    carbs: round2(targets.carbs - totals.carbs),
    fat: round2(targets.fat - totals.fat),
  };
}

export function bmiFromKgCm(weightKg: number, heightCm: number | null | undefined): number | null {
  const h = Number(heightCm);
  if (!(weightKg > 0) || !(h > 0)) return null;
  const m = h / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}
