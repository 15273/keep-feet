/** Rule-based free-text meal parser (C20) — mirrors prototype logic against food DB. */

export type FoodRow = {
  id: string;
  name: string;
  kcal_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  unit_name: string | null;
  unit_grams: number | null;
};

export type ParsedItem = {
  foodId: string;
  name: string;
  qtyG: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  guess: boolean;
};

const NUMW: Record<string, number> = {
  חצי: 0.5,
  רבע: 0.25,
  אחד: 1,
  אחת: 1,
  שני: 2,
  שתי: 2,
  שניים: 2,
  שתיים: 2,
  שלוש: 3,
  שלושה: 3,
  ארבע: 4,
  ארבעה: 4,
  חמש: 5,
  חמישה: 5,
};

const STOPW = new Set([
  "גרם",
  "גרמים",
  "גר׳",
  "של",
  "עם",
  "כוס",
  "כוסות",
  "כף",
  "כפות",
  "כפית",
  "כפיות",
  "פרוסה",
  "פרוסות",
  "פרוסת",
  "יחידה",
  "יחידות",
  "מנה",
  "קצת",
  "בערך",
  "אכלתי",
  "לפני",
  "אחרי",
]);

const UNITG: Record<string, number> = { כוס: 150, כף: 15, כפית: 5, פרוסה: 30 };
const UNITN: Record<string, string> = {
  כוס: "כוס",
  כוסות: "כוס",
  כף: "כף",
  כפות: "כף",
  כפית: "כפית",
  כפיות: "כפית",
  פרוסה: "פרוסה",
  פרוסות: "פרוסה",
  פרוסת: "פרוסה",
};

function stem(w: string) {
  return w
    .replace(/^ו(?=\S{3})/, "")
    .replace(/(ים|ות|יות)$/, "")
    .replace(/ה$/, "");
}

function macrosFor(f: FoodRow, grams: number) {
  const k = grams / 100;
  return {
    kcal: Math.round(Number(f.kcal_per_100g) * k * 10) / 10,
    protein: Math.round(Number(f.protein_per_100g) * k * 10) / 10,
    carbs: Math.round(Number(f.carbs_per_100g) * k * 10) / 10,
    fat: Math.round(Number(f.fat_per_100g) * k * 10) / 10,
  };
}

export function parseMealText(
  text: string,
  foods: FoodRow[],
): { items: ParsedItem[]; miss: string[] } {
  const segs = text
    .split(/[,\n+;]+|\s(?=ו\S)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const items: ParsedItem[] = [];
  const miss: string[] = [];

  for (const seg of segs) {
    const s = seg.replace(/^ו(?=\S)/, "");
    const m = s.match(/(\d+(?:[.,]\d+)?)\s*(גרם|גרמים|גר׳)?/);
    let qty = 1;
    let grams: number | null = null;
    if (m) {
      qty = parseFloat(m[1].replace(",", "."));
      if (m[2]) grams = qty;
    }
    const words = s.replace(/[\d.,]+/g, " ").split(/\s+/).filter(Boolean);
    if (!m) {
      for (const w of words) {
        if (NUMW[w] !== undefined) {
          qty = NUMW[w];
          break;
        }
      }
    }
    const uw = words.find((w) => UNITN[w]);
    const un = uw ? UNITN[uw] : null;
    const keys = words
      .filter((w) => !STOPW.has(w) && NUMW[w] === undefined)
      .map(stem)
      .filter((w) => w.length >= 2);

    let best = -1;
    let bs = 0;
    foods.forEach((f, i) => {
      let sc = 0;
      for (const k of keys) {
        if (f.name.includes(k)) sc += k.length;
      }
      if (sc > bs || (sc === bs && sc > 0 && best >= 0 && f.name.length < foods[best].name.length)) {
        bs = sc;
        best = i;
      }
    });
    if (best < 0 || bs < 2) {
      miss.push(seg);
      continue;
    }
    const f = foods[best];
    let g: number;
    let guess = false;
    if (grams != null) g = grams;
    else if (un && f.unit_name === un) g = qty * Number(f.unit_grams || 1);
    else if (un) g = qty * (UNITG[un] || 100);
    else if (f.unit_name && f.unit_grams) g = qty * Number(f.unit_grams);
    else {
      g = qty * 100;
      guess = true;
    }
    g = Math.round(g);
    const macros = macrosFor(f, g);
    items.push({
      foodId: f.id,
      name: `${f.name} ${g} גרם`,
      qtyG: g,
      ...macros,
      guess,
    });
  }
  return { items, miss };
}

/** Auto-suggest food alternatives by close kcal/macros (M11 / C17). */
export function suggestFoodAlternatives(
  target: { kcal: number; protein: number; carbs: number; fat: number },
  foods: FoodRow[],
  opts?: { excludeName?: string; limit?: number; qtyG?: number },
) {
  const qty = opts?.qtyG ?? 100;
  const limit = opts?.limit ?? 5;
  const scored = foods
    .filter((f) => f.name !== opts?.excludeName)
    .map((f) => {
      const m = macrosFor(f, qty);
      const dist =
        Math.abs(m.kcal - target.kcal) / Math.max(target.kcal, 1) +
        Math.abs(m.protein - target.protein) / Math.max(target.protein, 1) * 0.5 +
        Math.abs(m.carbs - target.carbs) / Math.max(target.carbs, 1) * 0.3 +
        Math.abs(m.fat - target.fat) / Math.max(target.fat, 1) * 0.3;
      return { food: f, macros: m, qtyG: qty, dist };
    })
    .filter((x) => x.dist < 0.45)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit);

  return scored.map((s) => ({
    foodId: s.food.id,
    name: s.food.name,
    qtyG: s.qtyG,
    kcal: s.macros.kcal,
    protein: s.macros.protein,
    carbs: s.macros.carbs,
    fat: s.macros.fat,
    score: Math.round((1 - s.dist) * 100),
  }));
}
