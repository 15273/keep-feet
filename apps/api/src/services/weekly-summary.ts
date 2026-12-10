import sharp from "sharp";
import type { DbClient } from "../db/pool.js";
import { putPrivateObject, signedPrivateGetUrl, getPublicObjectBuffer } from "../lib/s3.js";

export type SummaryComputed = {
  name: string;
  periodStart: string;
  periodEnd: string;
  dailyKcal: number[];
  avgKcal: number;
  targetKcal: number;
  avgSteps: number;
  workoutsDone: number;
  workoutsPlan: number;
  workingWeights: Array<{ name: string; weight: number }>;
  bodyWeight: number | null;
  bodyWeightChange: number | null;
  girthChanges: Array<{ area: string; from: number; to: number; change: number }>;
};

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function defaultPeriod(): { start: string; end: string } {
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - ((end.getUTCDay() + 6) % 7)); // last Sunday-ish week end = today adjusted
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 6);
  return { start: isoDate(start), end: isoDate(end) };
}

export async function computeClientSummary(
  c: DbClient,
  clientId: string,
  periodStart: string,
  periodEnd: string,
): Promise<SummaryComputed | null> {
  const { rows: clients } = await c.query(
    `SELECT cl.*, u.name, u.phone, u.status AS user_status,
            m.status AS membership_status, m.ends_at
     FROM clients cl
     JOIN users u ON u.id = cl.user_id
     LEFT JOIN LATERAL (
       SELECT * FROM memberships WHERE client_id=cl.id AND deleted_at IS NULL
       ORDER BY created_at DESC LIMIT 1
     ) m ON true
     WHERE cl.id=$1 AND cl.deleted_at IS NULL`,
    [clientId],
  );
  const cl = clients[0];
  if (!cl) return null;

  const expired =
    cl.frozen ||
    cl.membership_status === "expired" ||
    (cl.ends_at && String(cl.ends_at).slice(0, 10) < periodEnd);
  if (expired || cl.user_status === "inactive") return null;

  const days: string[] = [];
  for (
    let d = new Date(periodStart + "T12:00:00Z");
    d <= new Date(periodEnd + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    days.push(isoDate(d));
  }

  const { rows: foodDays } = await c.query(
    `SELECT logged_on::text AS d, COALESCE(SUM(kcal),0)::float AS k
     FROM food_logs
     WHERE client_id=$1 AND eaten AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date
     GROUP BY logged_on`,
    [clientId, periodStart, periodEnd],
  );
  const byDay = new Map(foodDays.map((r) => [String(r.d).slice(0, 10), Number(r.k)]));
  const dailyKcal = days.map((d) => byDay.get(d) ?? 0);
  const avgKcal = dailyKcal.reduce((a, b) => a + b, 0) / Math.max(days.length, 1);

  const { rows: steps } = await c.query(
    `SELECT COALESCE(AVG(value),0)::float AS a FROM measurements
     WHERE client_id=$1 AND mtype='steps' AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date`,
    [clientId, periodStart, periodEnd],
  );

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

  const { rows: weights } = await c.query(
    `SELECT e.name_he, MAX(s.weight)::float AS w
     FROM workout_log_sets s
     JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
     JOIN workout_logs w ON w.id = le.workout_log_id
     JOIN exercises e ON e.id = le.exercise_id
     WHERE w.client_id=$1 AND s.done AND s.weight IS NOT NULL
       AND w.logged_on BETWEEN $2::date AND $3::date
     GROUP BY e.name_he
     ORDER BY w DESC NULLS LAST
     LIMIT 6`,
    [clientId, periodStart, periodEnd],
  );

  const { rows: bw } = await c.query(
    `SELECT value::float AS v, logged_on FROM measurements
     WHERE client_id=$1 AND mtype='weight' AND deleted_at IS NULL
     ORDER BY logged_on DESC LIMIT 20`,
    [clientId],
  );
  const latest = bw[0] ? Number(bw[0].v) : null;
  const weekAgo = bw.find((r) => String(r.logged_on).slice(0, 10) <= periodStart);
  const change = latest != null && weekAgo ? latest - Number(weekAgo.v) : null;

  const { rows: girthAreas } = await c.query(
    `SELECT DISTINCT area FROM measurements
     WHERE client_id=$1 AND mtype='girth' AND area IS NOT NULL AND deleted_at IS NULL`,
    [clientId],
  );
  const girthChanges = [];
  for (const g of girthAreas) {
    const { rows: series } = await c.query(
      `SELECT value::float AS v, logged_on FROM measurements
       WHERE client_id=$1 AND mtype='girth' AND area=$2 AND deleted_at IS NULL
       ORDER BY logged_on`,
      [clientId, g.area],
    );
    if (series.length < 1) continue;
    const to = Number(series[series.length - 1].v);
    const fromRow =
      series.find((r) => String(r.logged_on).slice(0, 10) >= periodStart) ?? series[0];
    const from = Number(fromRow.v);
    girthChanges.push({ area: g.area as string, from, to, change: Math.round((to - from) * 10) / 10 });
  }

  return {
    name: cl.name,
    periodStart,
    periodEnd,
    dailyKcal,
    avgKcal: Math.round(avgKcal),
    targetKcal: Number(cl.target_kcal) || 0,
    avgSteps: Math.round(Number(steps[0]?.a) || 0),
    workoutsDone: workouts[0]?.n ?? 0,
    workoutsPlan: planN[0]?.n ?? 4,
    workingWeights: weights.map((w) => ({ name: w.name_he, weight: Number(w.w) })),
    bodyWeight: latest,
    bodyWeightChange: change != null ? Math.round(change * 10) / 10 : null,
    girthChanges,
  };
}

export function fillTemplate(
  tpl: string,
  data: SummaryComputed,
  note = "",
): string {
  const dates = `${data.periodStart.slice(5)}–${data.periodEnd.slice(5)}`;
  const deviations = data.targetKcal
    ? `${data.avgKcal - data.targetKcal > 0 ? "+" : ""}${data.avgKcal - data.targetKcal}`
    : "—";
  return tpl
    .replaceAll("{{name}}", data.name)
    .replaceAll("{{dates}}", dates)
    .replaceAll("{{calories}}", String(data.avgKcal))
    .replaceAll("{{target}}", String(data.targetKcal))
    .replaceAll("{{deviations}}", deviations)
    .replaceAll("{{steps}}", String(data.avgSteps))
    .replaceAll("{{workouts}}", `${data.workoutsDone}/${data.workoutsPlan}`)
    .replaceAll("{{weight}}", data.bodyWeight != null ? `${data.bodyWeight}` : "—")
    .replaceAll(
      "{{change}}",
      data.bodyWeightChange != null
        ? `${data.bodyWeightChange > 0 ? "+" : ""}${data.bodyWeightChange}`
        : "—",
    )
    .replaceAll("{{note}}", note);
}

function escSvg(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function renderSummaryPng(
  data: SummaryComputed,
  opts?: { logoBuf?: Buffer | null; brand?: string },
): Promise<Buffer> {
  const W = 1080;
  const rowH = 72;
  const girthN = data.girthChanges.length;
  const H = 330 + 7 * rowH + 110 + (1 + girthN) * 70 + 120;
  const brand = opts?.brand ?? "AVIVFIT";
  const days = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

  let y = 80;
  const lines: string[] = [];
  lines.push(
    `<text x="540" y="${y}" text-anchor="middle" font-size="42" font-weight="700" fill="#121417" font-family="Arial,Helvetica,sans-serif">${escSvg(brand)}</text>`,
  );
  y += 50;
  lines.push(
    `<text x="540" y="${y}" text-anchor="middle" font-size="28" fill="#121417" font-family="Arial,Helvetica,sans-serif">סיכום שבועי · ${escSvg(data.name)}</text>`,
  );
  y += 40;
  lines.push(
    `<text x="540" y="${y}" text-anchor="middle" font-size="22" fill="#5c6570" font-family="Arial,Helvetica,sans-serif">${escSvg(data.periodStart)} – ${escSvg(data.periodEnd)}</text>`,
  );
  y += 60;

  const row = (label: string, value: string) => {
    lines.push(
      `<text x="80" y="${y}" font-size="26" fill="#5c6570" font-family="Arial,Helvetica,sans-serif">${escSvg(label)}</text>`,
    );
    lines.push(
      `<text x="1000" y="${y}" text-anchor="end" font-size="28" font-weight="700" fill="#121417" font-family="Arial,Helvetica,sans-serif">${escSvg(value)}</text>`,
    );
    y += rowH;
  };

  row("קלוריות ממוצע / יעד", `${data.avgKcal} / ${data.targetKcal}`);
  row("צעדים ממוצע", String(data.avgSteps));
  row("אימונים", `${data.workoutsDone} / ${data.workoutsPlan}`);
  row(
    "משקל",
    data.bodyWeight != null
      ? `${data.bodyWeight} ק״ג${data.bodyWeightChange != null ? ` (${data.bodyWeightChange > 0 ? "+" : ""}${data.bodyWeightChange})` : ""}`
      : "—",
  );

  // daily kcal mini bars
  y += 20;
  lines.push(
    `<text x="80" y="${y}" font-size="24" fill="#5c6570" font-family="Arial,Helvetica,sans-serif">קלוריות לפי יום</text>`,
  );
  y += 30;
  const maxK = Math.max(...data.dailyKcal, data.targetKcal, 1);
  const barW = 110;
  data.dailyKcal.forEach((k, i) => {
    const h = Math.round((k / maxK) * 120);
    const x = 80 + i * (barW + 20);
    lines.push(
      `<rect x="${x}" y="${y + 120 - h}" width="${barW}" height="${h}" rx="8" fill="#2f6fed"/>`,
    );
    lines.push(
      `<text x="${x + barW / 2}" y="${y + 150}" text-anchor="middle" font-size="18" fill="#5c6570" font-family="Arial,Helvetica,sans-serif">${days[i] ?? i}</text>`,
    );
  });
  y += 190;

  for (const g of data.girthChanges) {
    row(`היקף ${g.area}`, `${g.to} (${g.change > 0 ? "+" : ""}${g.change})`);
  }

  if (data.workingWeights.length) {
    y += 10;
    lines.push(
      `<text x="80" y="${y}" font-size="24" fill="#5c6570" font-family="Arial,Helvetica,sans-serif">משקלי עבודה</text>`,
    );
    y += 40;
    for (const w of data.workingWeights.slice(0, 4)) {
      lines.push(
        `<text x="100" y="${y}" font-size="22" fill="#121417" font-family="Arial,Helvetica,sans-serif">${escSvg(w.name)} · ${w.weight} ק״ג</text>`,
      );
      y += 36;
    }
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="100%" height="100%" fill="#f6f4ef"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="28" fill="#ffffff" stroke="#e4e0d8"/>
  ${lines.join("\n  ")}
</svg>`;

  let img = sharp(Buffer.from(svg)).png();
  if (opts?.logoBuf) {
    const logo = await sharp(opts.logoBuf).resize(96, 96, { fit: "inside" }).png().toBuffer();
    img = sharp(await img.toBuffer()).composite([{ input: logo, top: 56, left: 56 }]);
  }
  return img.toBuffer();
}

export async function storeSummaryImage(
  clientId: string,
  periodStart: string,
  buf: Buffer,
): Promise<string | null> {
  const key = `weekly-summaries/${clientId}/${periodStart}.png`;
  try {
    await putPrivateObject(key, buf, "image/png");
    return key;
  } catch {
    // CI / offline: still return summaries without image when S3 is unavailable
    return null;
  }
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
