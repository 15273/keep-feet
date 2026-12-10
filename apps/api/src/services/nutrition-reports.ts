import type { DbClient } from "../db/pool.js";
import { formatDateInJerusalem } from "../lib/time.js";
import {
  addLogToTotals,
  emptyTotals,
  remainingVsTargets,
  type DayTotals,
} from "./nutrition-math.js";

export type ReportPeriod = "day" | "week" | "month";

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Normalize pg DATE / Date / ISO string to YYYY-MM-DD. */
function ymd(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return formatDateInJerusalem(value);
  return formatDateInJerusalem(String(value));
}

export function periodRange(
  period: ReportPeriod,
  anchor: string,
): { start: string; end: string; days: string[] } {
  const end = new Date(anchor + "T12:00:00Z");
  const start = new Date(end);
  if (period === "day") {
    /* same day */
  } else if (period === "week") {
    start.setUTCDate(end.getUTCDate() - 6);
  } else {
    start.setUTCDate(end.getUTCDate() - 29);
  }
  const days: string[] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(isoDate(d));
  }
  return { start: isoDate(start), end: isoDate(end), days };
}

export type NutritionReport = {
  period: ReportPeriod;
  start: string;
  end: string;
  targets: { kcal: number; protein: number; carbs: number; fat: number };
  days: Array<{
    date: string;
    totals: DayTotals;
    remaining: ReturnType<typeof remainingVsTargets>;
    logged: boolean;
    adherencePct: number | null;
  }>;
  averages: DayTotals & { adherencePct: number | null; daysLogged: number; daysTotal: number };
  macroSplit: { proteinPct: number; carbsPct: number; fatPct: number };
  calorieTrend: Array<{ date: string; kcal: number; target: number }>;
  entries: Array<Record<string, unknown>>;
};

export async function buildNutritionReport(
  c: DbClient,
  clientId: string,
  period: ReportPeriod,
  anchorDate: string,
): Promise<NutritionReport> {
  const { start, end, days } = periodRange(period, anchorDate);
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

  const { rows: logs } = await c.query(
    `SELECT id, logged_on, meal_name, name, qty_g, kcal, protein, carbs, fat,
            fiber, sugar, sodium_mg, source, eaten, food_id, created_at
     FROM food_logs
     WHERE client_id=$1 AND deleted_at IS NULL AND eaten=true
       AND logged_on >= $2::date AND logged_on <= $3::date
     ORDER BY logged_on, created_at`,
    [clientId, start, end],
  );

  const byDay = new Map<string, DayTotals>();
  for (const d of days) byDay.set(d, emptyTotals());
  for (const row of logs) {
    const key = ymd(row.logged_on);
    const cur = byDay.get(key) ?? emptyTotals();
    byDay.set(key, addLogToTotals(cur, row));
  }

  const dayRows = days.map((date) => {
    const totals = byDay.get(date) ?? emptyTotals();
    const remaining = remainingVsTargets(totals, targets);
    const logged = totals.kcal > 0 || logs.some((l) => ymd(l.logged_on) === date);
    const adherencePct =
      targets.kcal > 0 && logged
        ? Math.round((totals.kcal / targets.kcal) * 100)
        : null;
    return { date, totals, remaining, logged, adherencePct };
  });

  const loggedDays = dayRows.filter((d) => d.logged);
  const sum = loggedDays.reduce((a, d) => addLogToTotals(a, {
    kcal: d.totals.kcal,
    protein: d.totals.protein,
    carbs: d.totals.carbs,
    fat: d.totals.fat,
    fiber: d.totals.fiber,
    sugar: d.totals.sugar,
    sodium_mg: d.totals.sodiumMg,
  }), emptyTotals());
  const n = Math.max(1, loggedDays.length);
  const averages: NutritionReport["averages"] = {
    kcal: Math.round((sum.kcal / n) * 10) / 10,
    protein: Math.round((sum.protein / n) * 10) / 10,
    carbs: Math.round((sum.carbs / n) * 10) / 10,
    fat: Math.round((sum.fat / n) * 10) / 10,
    fiber: Math.round((sum.fiber / n) * 10) / 10,
    sugar: Math.round((sum.sugar / n) * 10) / 10,
    sodiumMg: Math.round((sum.sodiumMg / n) * 10) / 10,
    daysLogged: loggedDays.length,
    daysTotal: days.length,
    adherencePct:
      targets.kcal > 0 && loggedDays.length
        ? Math.round((sum.kcal / n / targets.kcal) * 100)
        : null,
  };

  const macroKcal = {
    p: averages.protein * 4,
    c: averages.carbs * 4,
    f: averages.fat * 9,
  };
  const macroTotal = macroKcal.p + macroKcal.c + macroKcal.f || 1;
  const macroSplit = {
    proteinPct: Math.round((macroKcal.p / macroTotal) * 100),
    carbsPct: Math.round((macroKcal.c / macroTotal) * 100),
    fatPct: Math.round((macroKcal.f / macroTotal) * 100),
  };

  return {
    period,
    start,
    end,
    targets,
    days: dayRows,
    averages,
    macroSplit,
    calorieTrend: dayRows.map((d) => ({
      date: d.date,
      kcal: d.totals.kcal,
      target: targets.kcal,
    })),
    entries: logs,
  };
}

export function nutritionReportToCsv(report: NutritionReport): string {
  const lines = [
    "date,name,meal,qty_g,kcal,protein,carbs,fat,fiber,sugar,sodium_mg,source",
  ];
  for (const e of report.entries) {
    const row = [
      ymd(e.logged_on),
      csvEscape(String(e.name ?? "")),
      csvEscape(String(e.meal_name ?? "")),
      e.qty_g,
      e.kcal,
      e.protein,
      e.carbs,
      e.fat,
      e.fiber,
      e.sugar,
      e.sodium_mg,
      e.source,
    ];
    lines.push(row.join(","));
  }
  lines.push("");
  lines.push(
    `summary,avg_kcal,${report.averages.kcal},adherence_pct,${report.averages.adherencePct ?? ""},days_logged,${report.averages.daysLogged}/${report.averages.daysTotal}`,
  );
  return lines.join("\n");
}

function csvEscape(s: string): string {
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export type NutritionFlag = {
  clientId: string;
  name: string;
  flag: "no_log" | "under" | "over";
  daysLogged: number;
  avgKcal: number;
  targetKcal: number;
  adherencePct: number | null;
};

/** Coach roster flags: no recent logs or far off target (±15%). */
export async function listNutritionFlags(
  c: DbClient,
  coachUserId: string,
  lookbackDays = 7,
): Promise<NutritionFlag[]> {
  const { rows } = await c.query(
    `SELECT cl.id, u.name, cl.target_kcal,
            (SELECT COUNT(DISTINCT logged_on)::int FROM food_logs fl
              WHERE fl.client_id=cl.id AND fl.eaten AND fl.deleted_at IS NULL
                AND fl.logged_on >= CURRENT_DATE - ($2::int - 1)) AS days_logged,
            (SELECT COALESCE(AVG(day_kcal),0)::float FROM (
               SELECT logged_on, SUM(kcal) AS day_kcal FROM food_logs
               WHERE client_id=cl.id AND eaten AND deleted_at IS NULL
                 AND logged_on >= CURRENT_DATE - ($2::int - 1)
               GROUP BY logged_on
             ) x) AS avg_kcal
     FROM clients cl
     JOIN users u ON u.id = cl.user_id
     WHERE cl.deleted_at IS NULL AND cl.frozen = false
       AND (cl.coach_id = $1 OR EXISTS (
         SELECT 1 FROM users au WHERE au.id=$1 AND au.role='admin'
       ))
     ORDER BY u.name`,
    [coachUserId, lookbackDays],
  );

  const out: NutritionFlag[] = [];
  for (const r of rows) {
    const target = Number(r.target_kcal) || 0;
    const avg = Number(r.avg_kcal) || 0;
    const daysLogged = Number(r.days_logged) || 0;
    const adherencePct = target > 0 && daysLogged > 0 ? Math.round((avg / target) * 100) : null;
    let flag: NutritionFlag["flag"] | null = null;
    if (daysLogged === 0) flag = "no_log";
    else if (target > 0 && (avg > target * 1.15 || avg < target * 0.85)) {
      flag = avg > target ? "over" : "under";
    }
    if (flag) {
      out.push({
        clientId: r.id,
        name: r.name,
        flag,
        daysLogged,
        avgKcal: Math.round(avg),
        targetKcal: target,
        adherencePct,
      });
    }
  }
  return out;
}
