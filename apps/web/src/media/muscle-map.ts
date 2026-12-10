/**
 * Front + back muscle map renderer (vanilla SVG).
 * Polygon data from react-body-highlighter (MIT).
 */
import { anteriorData, posteriorData, type BodyMuscle } from "./body-polygons";
import labels from "./muscle-labels.json";
import exerciseMuscles from "./exercise-muscles.json";

const ID_TO_HE = labels.idToHe as Record<string, string>;

const PRIMARY = "#E53935";
const SECONDARY = "#EF9A9A";
const BASE = "#3A424A";
const OUTLINE = "#2A3036";

export type MuscleIntensity = "primary" | "secondary" | "none";

function colorFor(m: string, primary: Set<string>, secondary: Set<string>): string {
  if (primary.has(m)) return PRIMARY;
  if (secondary.has(m)) return SECONDARY;
  return BASE;
}

function renderSide(
  side: "anterior" | "posterior",
  primary: Set<string>,
  secondary: Set<string>,
): string {
  const data = side === "anterior" ? anteriorData : posteriorData;
  const vb = side === "anterior" ? "0 0 100 200" : "0 0 100 220";
  const label = side === "anterior" ? "קדמי" : "אחורי";
  const polys = data
    .flatMap((entry) =>
      entry.points.map(
        (pts) =>
          `<polygon data-muscle="${entry.muscle}" points="${pts.trim()}" fill="${colorFor(
            entry.muscle,
            primary,
            secondary,
          )}" stroke="${OUTLINE}" stroke-width="0.35"/>`,
      ),
    )
    .join("");
  return `<div class="mmap-side"><div class="mmap-cap">${label}</div><svg class="mmap-svg" viewBox="${vb}" role="img" aria-label="מפת שרירים ${label}">${polys}</svg></div>`;
}

export function hebrewMuscleName(id: string): string {
  return ID_TO_HE[id] || id;
}

export function musclesForExercise(code: string): { primary: string[]; secondary: string[] } {
  const row = (exerciseMuscles as Record<string, { primary: string[]; secondary: string[] }>)[code];
  return row ? { primary: row.primary || [], secondary: row.secondary || [] } : { primary: [], secondary: [] };
}

export function muscleMapHtml(opts: {
  code?: string;
  primary?: string[];
  secondary?: string[];
}): string {
  let primary = opts.primary || [];
  let secondary = opts.secondary || [];
  if ((!primary.length && !secondary.length) && opts.code) {
    const m = musclesForExercise(opts.code);
    primary = m.primary;
    secondary = m.secondary;
  }
  const pSet = new Set(primary);
  const sSet = new Set(secondary.filter((m) => !pSet.has(m)));

  const legendItems: string[] = [];
  for (const m of primary) {
    legendItems.push(
      `<li><i class="mmap-dot primary" aria-hidden="true"></i><span>${escapeHtml(hebrewMuscleName(m))}</span><span class="muted small">ראשי</span></li>`,
    );
  }
  for (const m of secondary) {
    if (pSet.has(m)) continue;
    legendItems.push(
      `<li><i class="mmap-dot secondary" aria-hidden="true"></i><span>${escapeHtml(hebrewMuscleName(m))}</span><span class="muted small">משני</span></li>`,
    );
  }

  return `<section class="mmap card" aria-label="מפת שרירים">
    <h2>שרירים פעילים</h2>
    <div class="mmap-grid">
      ${renderSide("anterior", pSet, sSet)}
      ${renderSide("posterior", pSet, sSet)}
    </div>
    ${
      legendItems.length
        ? `<ul class="mmap-legend">${legendItems.join("")}</ul>`
        : `<div class="small muted">אין מיפוי שרירים לתרגיל זה</div>`
    }
  </section>`;
}

function escapeHtml(s: string): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}

export type { BodyMuscle };
