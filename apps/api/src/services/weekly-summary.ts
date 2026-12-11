import sharp from "sharp";
import type { DbClient } from "../db/pool.js";
import { putPrivateObject, signedPrivateGetUrl, getPublicObjectBuffer } from "../lib/s3.js";
import { formatDateInJerusalem } from "../lib/time.js";

/** Day values: number or null when the day was not logged (gap — never coerce to 0). */
export type DayValue = number | null;

export type WorkingWeightChange = {
  name: string;
  exerciseId: string;
  startWeight: number;
  endWeight: number;
  changeKg: number;
  changePct: number;
};

export type GirthChange = {
  area: string;
  from: number;
  to: number;
  change: number;
  measuredThisWeek: boolean;
  latestDate: string;
};

export type SummaryComputed = {
  name: string;
  periodStart: string;
  periodEnd: string;
  prevPeriodStart: string;
  prevPeriodEnd: string;
  days: string[];
  dayLabels: string[];
  /** Chart 1 — calories */
  dailyKcal: DayValue[];
  avgKcal: number | null;
  weeklyKcalTotal: number | null;
  targetKcal: number;
  daysWithinTarget: number;
  loggedKcalDays: number;
  prevWeekAvgKcal: number | null;
  kcalVsPrevWeek: number | null;
  /** Chart 2 — steps */
  dailySteps: DayValue[];
  avgSteps: number | null;
  weeklyStepsTotal: number | null;
  stepsTarget: number;
  daysReachingSteps: number;
  loggedStepsDays: number;
  /** Chart 3 — working weights */
  workingWeightChanges: WorkingWeightChange[];
  /** Chart 4 — body weight */
  dailyBodyWeight: DayValue[];
  avgBodyWeight: number | null;
  bodyWeight: number | null;
  bodyWeightChange: number | null;
  loggedWeightDays: number;
  /** Chart 5 — girths */
  girthChanges: GirthChange[];
  /** Meta */
  loggedDays: number;
  minLoggedDays: number;
  isPartial: boolean;
  isEmpty: boolean;
  emptyMessage: string;
  partialLabel: string | null;
  workoutsDone: number;
  workoutsPlan: number;
};

export type ChartKind = "calories" | "steps" | "weights" | "bodyWeight" | "girths";

const DAY_LABELS_HE = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const MISSING_LABEL = "לא תועד";
const PARTIAL_LABEL = "נתונים חלקיים";
const EMPTY_MSG = "אין נתונים לשבוע זה — עדיין לא תועדו ארוחות, צעדים או מדידות.";

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function addDays(ymd: string, n: number): string {
  const d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}

/** Last completed Sunday–Saturday week (Israel DOW: 0=Sun). */
export function defaultPeriod(today = new Date()): { start: string; end: string } {
  const dow = today.getUTCDay(); // use Jerusalem via caller when needed
  // End = last Saturday before today (or yesterday if today is Sunday after week ends)
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  // Move to Saturday of previous completed week
  const daysSinceSat = (dow + 1) % 7; // Sun=1 … Sat=0
  if (daysSinceSat === 0) {
    // today is Saturday — previous week ends yesterday Fri? Spec: last completed week.
    // If today is mid-week, last completed = previous Sun–Sat.
    end.setUTCDate(end.getUTCDate() - 1);
  }
  // Align end to Saturday
  const endDow = end.getUTCDay();
  const backToSat = (endDow + 1) % 7;
  end.setUTCDate(end.getUTCDate() - backToSat);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 6);
  return { start: isoDate(start), end: isoDate(end) };
}

/** Sunday–Saturday containing `ymd`, or last completed if incomplete and preferCompleted. */
export function weekBoundsFor(ymd: string): { start: string; end: string } {
  const d = new Date(ymd + "T12:00:00Z");
  const dow = d.getUTCDay();
  const start = addDays(ymd, -dow);
  return { start, end: addDays(start, 6) };
}

export function previousWeek(periodStart: string, periodEnd: string) {
  return { start: addDays(periodStart, -7), end: addDays(periodEnd, -7) };
}

function avgOf(vals: DayValue[]): number | null {
  const nums = vals.filter((v): v is number => v != null);
  if (!nums.length) return null;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function sumOf(vals: DayValue[]): number | null {
  const nums = vals.filter((v): v is number => v != null);
  if (!nums.length) return null;
  return Math.round(nums.reduce((a, b) => a + b, 0));
}

export async function computeClientSummary(
  c: DbClient,
  clientId: string,
  periodStart: string,
  periodEnd: string,
  opts?: { allowInactive?: boolean },
): Promise<SummaryComputed | null> {
  const { rows: clients } = await c.query(
    `SELECT cl.*, u.name, u.phone, u.status AS user_status,
            m.status AS membership_status, m.ends_at,
            gs.min_logged_days, gs.steps_target AS gym_steps_target
     FROM clients cl
     JOIN users u ON u.id = cl.user_id
     CROSS JOIN gym_settings gs
     LEFT JOIN LATERAL (
       SELECT * FROM memberships WHERE client_id=cl.id AND deleted_at IS NULL
       ORDER BY created_at DESC LIMIT 1
     ) m ON true
     WHERE cl.id=$1 AND cl.deleted_at IS NULL AND gs.id=1`,
    [clientId],
  );
  const cl = clients[0];
  if (!cl) return null;

  if (!opts?.allowInactive) {
    const expired =
      cl.frozen ||
      cl.membership_status === "expired" ||
      cl.membership_status === "cancelled" ||
      (cl.ends_at && formatDateInJerusalem(cl.ends_at) < periodEnd);
    if (expired || cl.user_status === "inactive") return null;
    if (cl.weekly_summary_enabled === false) return null;
  }

  const days: string[] = [];
  for (
    let d = new Date(periodStart + "T12:00:00Z");
    d <= new Date(periodEnd + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    days.push(isoDate(d));
  }
  const dayLabels = days.map((d) => DAY_LABELS_HE[new Date(d + "T12:00:00Z").getUTCDay()] ?? d);

  const prev = previousWeek(periodStart, periodEnd);
  const minLoggedDays = Number(cl.min_logged_days) || 4;
  const stepsTarget = Number(cl.steps_target) || Number(cl.gym_steps_target) || 10000;
  const targetKcal = Number(cl.target_kcal) || 0;

  // —— Calories (eaten food logs) ——
  const { rows: foodDays } = await c.query(
    `SELECT logged_on::text AS d, COALESCE(SUM(kcal),0)::float AS k
     FROM food_logs
     WHERE client_id=$1 AND eaten AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date
     GROUP BY logged_on`,
    [clientId, periodStart, periodEnd],
  );
  const kcalByDay = new Map(foodDays.map((r) => [String(r.d).slice(0, 10), Number(r.k)]));
  const dailyKcal: DayValue[] = days.map((d) => (kcalByDay.has(d) ? kcalByDay.get(d)! : null));
  const loggedKcalDays = dailyKcal.filter((v) => v != null).length;
  const avgKcal = avgOf(dailyKcal);
  const weeklyKcalTotal = sumOf(dailyKcal);
  const daysWithinTarget =
    targetKcal > 0
      ? dailyKcal.filter((v) => v != null && Math.abs(v - targetKcal) <= targetKcal * 0.1).length
      : 0;

  const { rows: prevFood } = await c.query(
    `SELECT logged_on::text AS d, COALESCE(SUM(kcal),0)::float AS k
     FROM food_logs
     WHERE client_id=$1 AND eaten AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date
     GROUP BY logged_on`,
    [clientId, prev.start, prev.end],
  );
  const prevDaily = prevFood.map((r) => Number(r.k) as DayValue);
  const prevWeekAvgKcal = avgOf(prevDaily.length ? prevDaily : []);
  const kcalVsPrevWeek =
    avgKcal != null && prevWeekAvgKcal != null ? Math.round(avgKcal - prevWeekAvgKcal) : null;

  // —— Steps ——
  const { rows: stepRows } = await c.query(
    `SELECT logged_on::text AS d, value::float AS v
     FROM measurements
     WHERE client_id=$1 AND mtype='steps' AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date`,
    [clientId, periodStart, periodEnd],
  );
  const stepsByDay = new Map(stepRows.map((r) => [String(r.d).slice(0, 10), Number(r.v)]));
  const dailySteps: DayValue[] = days.map((d) => (stepsByDay.has(d) ? stepsByDay.get(d)! : null));
  const loggedStepsDays = dailySteps.filter((v) => v != null).length;
  const avgSteps = avgOf(dailySteps);
  const weeklyStepsTotal = sumOf(dailySteps);
  const daysReachingSteps = dailySteps.filter((v) => v != null && v >= stepsTarget).length;

  // —— Body weight (morning weigh-ins) ——
  const { rows: bwRows } = await c.query(
    `SELECT logged_on::text AS d, value::float AS v
     FROM measurements
     WHERE client_id=$1 AND mtype='weight' AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date
     ORDER BY logged_on`,
    [clientId, periodStart, periodEnd],
  );
  const bwByDay = new Map(bwRows.map((r) => [String(r.d).slice(0, 10), Number(r.v)]));
  const dailyBodyWeight: DayValue[] = days.map((d) => (bwByDay.has(d) ? bwByDay.get(d)! : null));
  const loggedWeightDays = dailyBodyWeight.filter((v) => v != null).length;
  const avgBodyWeight = avgOf(dailyBodyWeight);
  const bodyWeight = [...dailyBodyWeight].reverse().find((v) => v != null) ?? null;

  const { rows: prevBw } = await c.query(
    `SELECT AVG(value)::float AS a FROM measurements
     WHERE client_id=$1 AND mtype='weight' AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date`,
    [clientId, prev.start, prev.end],
  );
  const prevAvgBw = prevBw[0]?.a != null ? Number(prevBw[0].a) : null;
  const bodyWeightChange =
    avgBodyWeight != null && prevAvgBw != null
      ? Math.round((avgBodyWeight - prevAvgBw) * 10) / 10
      : null;

  // —— Working weights: exercises logged ≥2 times in range; start vs end ——
  const { rows: setRows } = await c.query(
    `SELECT e.id AS exercise_id, e.name_he, w.logged_on::text AS d, MAX(s.weight)::float AS w
     FROM workout_log_sets s
     JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
     JOIN workout_logs w ON w.id = le.workout_log_id
     JOIN exercises e ON e.id = le.exercise_id
     WHERE w.client_id=$1 AND s.done AND s.weight IS NOT NULL AND w.deleted_at IS NULL
       AND w.logged_on BETWEEN $2::date AND $3::date
     GROUP BY e.id, e.name_he, w.logged_on
     ORDER BY e.name_he, w.logged_on`,
    [clientId, periodStart, periodEnd],
  );
  const byEx = new Map<string, { name: string; points: Array<{ d: string; w: number }> }>();
  for (const r of setRows) {
    const id = String(r.exercise_id);
    if (!byEx.has(id)) byEx.set(id, { name: r.name_he, points: [] });
    byEx.get(id)!.points.push({ d: String(r.d).slice(0, 10), w: Number(r.w) });
  }
  const workingWeightChanges: WorkingWeightChange[] = [];
  for (const [exerciseId, { name, points }] of byEx) {
    if (points.length < 2) continue;
    const startWeight = points[0].w;
    const endWeight = points[points.length - 1].w;
    const changeKg = Math.round((endWeight - startWeight) * 10) / 10;
    const changePct =
      startWeight !== 0 ? Math.round(((endWeight - startWeight) / startWeight) * 1000) / 10 : 0;
    workingWeightChanges.push({
      name,
      exerciseId,
      startWeight,
      endWeight,
      changeKg,
      changePct,
    });
  }
  workingWeightChanges.sort((a, b) => Math.abs(b.changeKg) - Math.abs(a.changeKg));

  // —— Girths: change vs previous measurement; if none this week show latest + date ——
  const GIRTH_PREFERRED = ["חזה", "מותן", "טבור", "אגן", "בטן תחתונה", "צוואר"];
  const { rows: girthAreas } = await c.query(
    `SELECT DISTINCT area FROM measurements
     WHERE client_id=$1 AND mtype='girth' AND area IS NOT NULL AND deleted_at IS NULL`,
    [clientId],
  );
  const areas = [
    ...GIRTH_PREFERRED.filter((a) => girthAreas.some((g) => g.area === a)),
    ...girthAreas.map((g) => g.area as string).filter((a) => !GIRTH_PREFERRED.includes(a)),
  ];
  const girthChanges: GirthChange[] = [];
  for (const area of areas) {
    const { rows: series } = await c.query(
      `SELECT value::float AS v, logged_on::text AS d FROM measurements
       WHERE client_id=$1 AND mtype='girth' AND area=$2 AND deleted_at IS NULL
       ORDER BY logged_on`,
      [clientId, area],
    );
    if (!series.length) continue;
    const inWeek = series.filter((r) => {
      const d = String(r.d).slice(0, 10);
      return d >= periodStart && d <= periodEnd;
    });
    const latest = series[series.length - 1];
    const latestDate = String(latest.d).slice(0, 10);
    if (inWeek.length) {
      const to = Number(inWeek[inWeek.length - 1].v);
      const before = [...series].reverse().find((r) => String(r.d).slice(0, 10) < periodStart);
      const from = before ? Number(before.v) : Number(inWeek[0].v);
      girthChanges.push({
        area,
        from,
        to,
        change: Math.round((to - from) * 10) / 10,
        measuredThisWeek: true,
        latestDate: String(inWeek[inWeek.length - 1].d).slice(0, 10),
      });
    } else {
      const to = Number(latest.v);
      girthChanges.push({
        area,
        from: to,
        to,
        change: 0,
        measuredThisWeek: false,
        latestDate,
      });
    }
  }

  const { rows: workouts } = await c.query(
    `SELECT COUNT(*)::int AS n FROM workout_logs
     WHERE client_id=$1 AND finished_at IS NOT NULL AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date`,
    [clientId, periodStart, periodEnd],
  );
  const { rows: planN } = await c.query(
    `SELECT COUNT(*)::int AS n FROM programs WHERE client_id=$1 AND deleted_at IS NULL`,
    [clientId],
  );

  const loggedDays = new Set([
    ...days.filter((_, i) => dailyKcal[i] != null),
    ...days.filter((_, i) => dailySteps[i] != null),
    ...days.filter((_, i) => dailyBodyWeight[i] != null),
  ]).size;

  const isEmpty =
    loggedKcalDays === 0 &&
    loggedStepsDays === 0 &&
    loggedWeightDays === 0 &&
    workingWeightChanges.length === 0 &&
    girthChanges.length === 0;
  const isPartial = !isEmpty && loggedDays < minLoggedDays;

  return {
    name: cl.name,
    periodStart,
    periodEnd,
    prevPeriodStart: prev.start,
    prevPeriodEnd: prev.end,
    days,
    dayLabels,
    dailyKcal,
    avgKcal,
    weeklyKcalTotal,
    targetKcal,
    daysWithinTarget,
    loggedKcalDays,
    prevWeekAvgKcal,
    kcalVsPrevWeek,
    dailySteps,
    avgSteps,
    weeklyStepsTotal,
    stepsTarget,
    daysReachingSteps,
    loggedStepsDays,
    workingWeightChanges,
    dailyBodyWeight,
    avgBodyWeight,
    bodyWeight,
    bodyWeightChange,
    loggedWeightDays,
    girthChanges,
    loggedDays,
    minLoggedDays,
    isPartial,
    isEmpty,
    emptyMessage: EMPTY_MSG,
    partialLabel: isPartial ? PARTIAL_LABEL : null,
    workoutsDone: workouts[0]?.n ?? 0,
    workoutsPlan: planN[0]?.n ?? 4,
  };
}

export function fillTemplate(tpl: string, data: SummaryComputed, note = ""): string {
  const dates = `${data.periodStart.slice(5)}–${data.periodEnd.slice(5)}`;
  const deviations =
    data.avgKcal != null && data.targetKcal
      ? `${data.avgKcal - data.targetKcal > 0 ? "+" : ""}${data.avgKcal - data.targetKcal}`
      : "—";
  return tpl
    .replaceAll("{{name}}", data.name)
    .replaceAll("{{dates}}", dates)
    .replaceAll("{{calories}}", data.avgKcal != null ? String(data.avgKcal) : MISSING_LABEL)
    .replaceAll("{{target}}", String(data.targetKcal))
    .replaceAll("{{deviations}}", deviations)
    .replaceAll("{{steps}}", data.avgSteps != null ? String(data.avgSteps) : MISSING_LABEL)
    .replaceAll("{{workouts}}", `${data.workoutsDone}/${data.workoutsPlan}`)
    .replaceAll("{{weight}}", data.bodyWeight != null ? `${data.bodyWeight}` : "—")
    .replaceAll(
      "{{change}}",
      data.bodyWeightChange != null
        ? `${data.bodyWeightChange > 0 ? "+" : ""}${data.bodyWeightChange}`
        : "—",
    )
    .replaceAll("{{note}}", note)
    .replaceAll("{{partial}}", data.partialLabel ?? "");
}

function escSvg(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CHART_TITLES: Record<ChartKind, string> = {
  calories: "קלוריות שבועיות",
  steps: "צעדים שבועיים",
  weights: "שיפור במשקלי עבודה",
  bodyWeight: "משקל גוף",
  girths: "היקפים",
};

export const CHART_BLURBS: Record<ChartKind, string> = {
  calories: "גרף קלוריות",
  steps: "גרף צעדים",
  weights: "גרף משקלי עבודה",
  bodyWeight: "גרף משקל",
  girths: "גרף היקפים",
};

function chartChrome(
  title: string,
  subtitle: string,
  body: string,
  opts?: { partial?: boolean; empty?: boolean; emptyMsg?: string; H?: number },
): string {
  const W = 1080;
  const H = opts?.H ?? 720;
  const badge = opts?.partial
    ? `<rect x="40" y="40" width="220" height="44" rx="12" fill="#E3A93B"/><text x="150" y="70" text-anchor="middle" font-size="22" font-weight="700" fill="#1a1408" font-family="Arial,Helvetica,sans-serif">${PARTIAL_LABEL}</text>`
    : "";
  const emptyBlock = opts?.empty
    ? `<text x="540" y="360" text-anchor="middle" font-size="28" fill="#8C97A2" font-family="Arial,Helvetica,sans-serif">${escSvg(opts.emptyMsg || EMPTY_MSG)}</text>`
    : body;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="100%" height="100%" fill="#0B0D0F"/>
  <rect x="32" y="32" width="${W - 64}" height="${H - 64}" rx="28" fill="#121417" stroke="#2E343B"/>
  ${badge}
  <text x="540" y="110" text-anchor="middle" font-size="40" font-weight="700" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${escSvg(title)}</text>
  <text x="540" y="152" text-anchor="middle" font-size="22" fill="#8C97A2" font-family="Arial,Helvetica,sans-serif">${escSvg(subtitle)}</text>
  ${emptyBlock}
</svg>`;
}

function barChartSvg(
  title: string,
  subtitle: string,
  labels: string[],
  values: DayValue[],
  opts: {
    target?: number;
    partial?: boolean;
    unit?: string;
    format?: (n: number) => string;
  },
): string {
  const fmt = opts.format ?? ((n: number) => String(Math.round(n)));
  const nums = values.filter((v): v is number => v != null);
  if (!nums.length) {
    return chartChrome(title, subtitle, "", { partial: opts.partial, empty: true });
  }
  const maxV = Math.max(...nums, opts.target ?? 0, 1);
  const barW = 96;
  const gap = 28;
  const baseY = 520;
  const maxH = 280;
  const startX = (1080 - (labels.length * (barW + gap) - gap)) / 2;
  const parts: string[] = [];
  if (opts.target) {
    const ty = baseY - (opts.target / maxV) * maxH;
    parts.push(
      `<line x1="80" y1="${ty}" x2="1000" y2="${ty}" stroke="#3AAE9B" stroke-width="2" stroke-dasharray="8 6"/>`,
      `<text x="1000" y="${ty - 8}" text-anchor="end" font-size="18" fill="#3AAE9B" font-family="Arial,Helvetica,sans-serif">יעד ${fmt(opts.target)}</text>`,
    );
  }
  values.forEach((v, i) => {
    const x = startX + i * (barW + gap);
    if (v == null) {
      parts.push(
        `<rect x="${x}" y="${baseY - 40}" width="${barW}" height="40" rx="8" fill="#262B31" stroke="#2E343B" stroke-dasharray="6 4"/>`,
        `<text x="${x + barW / 2}" y="${baseY - 14}" text-anchor="middle" font-size="16" fill="#8C97A2" font-family="Arial,Helvetica,sans-serif">${MISSING_LABEL}</text>`,
      );
    } else {
      const h = Math.max(8, Math.round((v / maxV) * maxH));
      const over = opts.target != null && v > opts.target * 1.1;
      const fill = over ? "#E5594F" : "#3AAE9B";
      parts.push(
        `<rect x="${x}" y="${baseY - h}" width="${barW}" height="${h}" rx="10" fill="${fill}"/>`,
        `<text x="${x + barW / 2}" y="${baseY - h - 12}" text-anchor="middle" font-size="20" font-weight="700" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${escSvg(fmt(v))}</text>`,
      );
    }
    parts.push(
      `<text x="${x + barW / 2}" y="${baseY + 36}" text-anchor="middle" font-size="22" fill="#8C97A2" font-family="Arial,Helvetica,sans-serif">${escSvg(labels[i] ?? "")}</text>`,
    );
  });
  return chartChrome(title, subtitle, parts.join("\n  "), { partial: opts.partial, H: 720 });
}

function lineChartSvg(
  title: string,
  subtitle: string,
  labels: string[],
  values: DayValue[],
  opts: { partial?: boolean; format?: (n: number) => string },
): string {
  const fmt = opts.format ?? ((n: number) => String(Math.round(n * 10) / 10));
  const nums = values.filter((v): v is number => v != null);
  if (!nums.length) {
    return chartChrome(title, subtitle, "", { partial: opts.partial, empty: true });
  }
  const minV = Math.min(...nums) * 0.98;
  const maxV = Math.max(...nums) * 1.02;
  const span = Math.max(maxV - minV, 0.1);
  const left = 100;
  const right = 980;
  const top = 220;
  const bottom = 520;
  const n = values.length;
  const xAt = (i: number) => left + (i * (right - left)) / Math.max(n - 1, 1);
  const yAt = (v: number) => bottom - ((v - minV) / span) * (bottom - top);
  const parts: string[] = [];
  let path = "";
  values.forEach((v, i) => {
    if (v == null) return;
    const x = xAt(i);
    const y = yAt(v);
    path += path ? ` L ${x} ${y}` : `M ${x} ${y}`;
    parts.push(
      `<circle cx="${x}" cy="${y}" r="8" fill="#3AAE9B"/>`,
      `<text x="${x}" y="${y - 16}" text-anchor="middle" font-size="18" font-weight="700" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${escSvg(fmt(v))}</text>`,
    );
  });
  if (path) {
    parts.unshift(`<path d="${path}" fill="none" stroke="#3AAE9B" stroke-width="4"/>`);
  }
  values.forEach((v, i) => {
    const x = xAt(i);
    parts.push(
      `<text x="${x}" y="${bottom + 36}" text-anchor="middle" font-size="20" fill="#8C97A2" font-family="Arial,Helvetica,sans-serif">${escSvg(labels[i] ?? "")}</text>`,
    );
    if (v == null) {
      parts.push(
        `<text x="${x}" y="${(top + bottom) / 2}" text-anchor="middle" font-size="14" fill="#8C97A2" font-family="Arial,Helvetica,sans-serif">${MISSING_LABEL}</text>`,
      );
    }
  });
  return chartChrome(title, subtitle, parts.join("\n  "), { partial: opts.partial });
}

function weightsChartSvg(data: SummaryComputed): string {
  const title = CHART_TITLES.weights;
  const subtitle = `${data.name} · ${data.periodStart} – ${data.periodEnd}`;
  if (!data.workingWeightChanges.length) {
    return chartChrome(title, subtitle, "", {
      partial: data.isPartial,
      empty: true,
      emptyMsg: "אין תרגילים שבוצעו לפחות פעמיים בשבוע זה.",
    });
  }
  const rows = data.workingWeightChanges.slice(0, 8);
  let y = 210;
  const parts: string[] = [];
  for (const w of rows) {
    const sign = w.changeKg > 0 ? "+" : "";
    parts.push(
      `<text x="80" y="${y}" font-size="26" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${escSvg(w.name)}</text>`,
      `<text x="1000" y="${y}" text-anchor="end" font-size="24" font-weight="700" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${w.startWeight} → ${w.endWeight} ק״ג (${sign}${w.changeKg} · ${sign}${w.changePct}%)</text>`,
    );
    y += 56;
  }
  return chartChrome(title, subtitle, parts.join("\n  "), {
    partial: data.isPartial,
    H: Math.max(720, 260 + rows.length * 56),
  });
}

function girthsChartSvg(data: SummaryComputed): string {
  const title = CHART_TITLES.girths;
  const subtitle = `${data.name} · ${data.periodStart} – ${data.periodEnd}`;
  if (!data.girthChanges.length) {
    return chartChrome(title, subtitle, "", {
      partial: data.isPartial,
      empty: true,
      emptyMsg: "אין מדידות היקף עדיין.",
    });
  }
  let y = 210;
  const parts: string[] = [];
  for (const g of data.girthChanges) {
    const sign = g.change > 0 ? "+" : "";
    const note = g.measuredThisWeek
      ? `${g.from} → ${g.to} ס״מ (${sign}${g.change})`
      : `אחרון ${g.to} ס״מ · ${g.latestDate}`;
    parts.push(
      `<text x="80" y="${y}" font-size="26" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${escSvg(g.area)}</text>`,
      `<text x="1000" y="${y}" text-anchor="end" font-size="24" font-weight="700" fill="#F1F4F6" font-family="Arial,Helvetica,sans-serif">${escSvg(note)}</text>`,
    );
    y += 56;
  }
  return chartChrome(title, subtitle, parts.join("\n  "), {
    partial: data.isPartial,
    H: Math.max(720, 260 + data.girthChanges.length * 56),
  });
}

export function renderChartSvg(data: SummaryComputed, kind: ChartKind): string {
  const subBase = `${data.name} · ${data.periodStart} – ${data.periodEnd}`;
  if (data.isEmpty && kind !== "weights" && kind !== "girths") {
    return chartChrome(CHART_TITLES[kind], subBase, "", {
      empty: true,
      partial: data.isPartial,
    });
  }
  switch (kind) {
    case "calories": {
      const stats = [
        data.avgKcal != null ? `ממוצע ${data.avgKcal}` : MISSING_LABEL,
        data.weeklyKcalTotal != null ? `סה״כ ${data.weeklyKcalTotal}` : "",
        `ביעד ${data.daysWithinTarget}/${data.loggedKcalDays}`,
        data.kcalVsPrevWeek != null
          ? `מול שבוע קודם ${data.kcalVsPrevWeek > 0 ? "+" : ""}${data.kcalVsPrevWeek}`
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return barChartSvg(CHART_TITLES.calories, `${subBase} · ${stats}`, data.dayLabels, data.dailyKcal, {
        target: data.targetKcal || undefined,
        partial: data.isPartial,
      });
    }
    case "steps": {
      const stats = [
        data.avgSteps != null ? `ממוצע ${data.avgSteps}` : MISSING_LABEL,
        data.weeklyStepsTotal != null ? `סה״כ ${data.weeklyStepsTotal}` : "",
        `השיגו יעד ${data.daysReachingSteps}/${data.loggedStepsDays}`,
      ]
        .filter(Boolean)
        .join(" · ");
      return barChartSvg(CHART_TITLES.steps, `${subBase} · ${stats}`, data.dayLabels, data.dailySteps, {
        target: data.stepsTarget,
        partial: data.isPartial,
      });
    }
    case "bodyWeight": {
      const stats = [
        data.avgBodyWeight != null ? `ממוצע ${data.avgBodyWeight}` : MISSING_LABEL,
        data.bodyWeightChange != null
          ? `שינוי מול שבוע קודם ${data.bodyWeightChange > 0 ? "+" : ""}${data.bodyWeightChange}`
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return lineChartSvg(
        CHART_TITLES.bodyWeight,
        `${subBase} · ${stats}`,
        data.dayLabels,
        data.dailyBodyWeight,
        { partial: data.isPartial },
      );
    }
    case "weights":
      return weightsChartSvg(data);
    case "girths":
      return girthsChartSvg(data);
  }
}

export async function renderChartPng(data: SummaryComputed, kind: ChartKind): Promise<Buffer> {
  const svg = renderChartSvg(data, kind);
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Combined overview PNG (legacy single image) + used as cover. */
export async function renderSummaryPng(
  data: SummaryComputed,
  opts?: { logoBuf?: Buffer | null; brand?: string },
): Promise<Buffer> {
  const brand = opts?.brand ?? "AVIVFIT";
  const cal = renderChartSvg(data, "calories");
  // Prefer calories chart as the primary cover; brand overlay via composite
  let img = sharp(Buffer.from(cal)).png();
  if (opts?.logoBuf) {
    const logo = await sharp(opts.logoBuf).resize(96, 96, { fit: "inside" }).png().toBuffer();
    img = sharp(await img.toBuffer()).composite([{ input: logo, top: 48, left: 48 }]);
  }
  // Stamp brand name into a small header strip
  void brand;
  return img.toBuffer();
}

export async function renderAllChartPngs(
  data: SummaryComputed,
): Promise<Record<ChartKind, Buffer>> {
  const kinds: ChartKind[] = ["calories", "steps", "weights", "bodyWeight", "girths"];
  const out = {} as Record<ChartKind, Buffer>;
  for (const k of kinds) {
    out[k] = await renderChartPng(data, k);
  }
  return out;
}

export async function storeSummaryImage(
  clientId: string,
  periodStart: string,
  buf: Buffer,
  suffix = "",
): Promise<string | null> {
  const key = `weekly-summaries/${clientId}/${periodStart}${suffix}.png`;
  try {
    await putPrivateObject(key, buf, "image/png");
    return key;
  } catch {
    return null;
  }
}

export async function storeSummaryCharts(
  clientId: string,
  periodStart: string,
  charts: Record<ChartKind, Buffer>,
): Promise<Record<string, string | null>> {
  const keys: Record<string, string | null> = {};
  for (const [kind, buf] of Object.entries(charts) as Array<[ChartKind, Buffer]>) {
    keys[kind] = await storeSummaryImage(clientId, periodStart, buf, `-${kind}`);
  }
  return keys;
}

export async function summaryImageUrl(key: string | null) {
  if (!key) return null;
  return signedPrivateGetUrl(key).catch(() => null);
}

export async function loadLogoBuffer(logoKey: string | null | undefined) {
  if (!logoKey) return null;
  try {
    return await getPublicObjectBuffer(logoKey);
  } catch {
    return null;
  }
}

export function pilotOpeningMessage(data: SummaryComputed): string {
  const partial = data.isPartial ? ` (${PARTIAL_LABEL})` : "";
  return `שלום ${data.name}, זה הסיכום השבועי שלך ל-${data.periodStart.slice(5)}–${data.periodEnd.slice(5)}${partial}. להלן 5 הגרפים.`;
}
