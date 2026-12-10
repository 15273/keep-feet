import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import PgBoss from "pg-boss";
import pg from "pg";
import sharp from "sharp";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";

const here = dirname(fileURLToPath(import.meta.url));
for (const p of [resolve(here, "../../../.env"), resolve(process.cwd(), "../../.env")]) {
  if (existsSync(p)) {
    loadEnv({ path: p });
    break;
  }
}

const databaseUrl =
  process.env.DATABASE_URL ?? "postgres://avivfit:avivfit_dev_password@localhost:5432/avivfit";

const s3 = new S3Client({
  region: process.env.S3_REGION ?? "us-east-1",
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") === "true",
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "any",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "any",
  },
});
const mediaBucket = process.env.S3_BUCKET_MEDIA ?? "avivfit-media";
const privateBucket = process.env.S3_BUCKET_PRIVATE ?? "avivfit-private";

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function defaultPeriod() {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 6);
  return { start: isoDate(start), end: isoDate(end) };
}

function fillTemplate(tpl: string, data: Record<string, unknown>, note = "") {
  const dates = `${String(data.periodStart).slice(5)}–${String(data.periodEnd).slice(5)}`;
  const avg = Number(data.avgKcal) || 0;
  const target = Number(data.targetKcal) || 0;
  const deviations = target ? `${avg - target > 0 ? "+" : ""}${avg - target}` : "—";
  return tpl
    .replaceAll("{{name}}", String(data.name ?? ""))
    .replaceAll("{{dates}}", dates)
    .replaceAll("{{calories}}", String(avg))
    .replaceAll("{{target}}", String(target))
    .replaceAll("{{deviations}}", deviations)
    .replaceAll("{{steps}}", String(data.avgSteps ?? 0))
    .replaceAll("{{workouts}}", `${data.workoutsDone ?? 0}/${data.workoutsPlan ?? 0}`)
    .replaceAll("{{weight}}", data.bodyWeight != null ? String(data.bodyWeight) : "—")
    .replaceAll(
      "{{change}}",
      data.bodyWeightChange != null
        ? `${Number(data.bodyWeightChange) > 0 ? "+" : ""}${data.bodyWeightChange}`
        : "—",
    )
    .replaceAll("{{note}}", note);
}

async function computeAndStore(
  pool: pg.Pool,
  clientId: string,
  periodStart: string,
  periodEnd: string,
) {
  const { rows: clients } = await pool.query(
    `SELECT cl.*, u.name, u.status AS user_status, m.status AS membership_status, m.ends_at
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
    cl.membership_status !== "active" ||
    cl.user_status === "inactive" ||
    (cl.ends_at && String(cl.ends_at).slice(0, 10) < periodEnd);
  if (expired) return null;

  const days: string[] = [];
  for (
    let d = new Date(periodStart + "T12:00:00Z");
    d <= new Date(periodEnd + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    days.push(isoDate(d));
  }
  const { rows: foodDays } = await pool.query(
    `SELECT logged_on::text AS d, COALESCE(SUM(kcal),0)::float AS k
     FROM food_logs WHERE client_id=$1 AND eaten AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date GROUP BY logged_on`,
    [clientId, periodStart, periodEnd],
  );
  const byDay = new Map(foodDays.map((r) => [String(r.d).slice(0, 10), Number(r.k)]));
  const dailyKcal = days.map((d) => byDay.get(d) ?? 0);
  const avgKcal = Math.round(dailyKcal.reduce((a, b) => a + b, 0) / Math.max(days.length, 1));

  const { rows: steps } = await pool.query(
    `SELECT COALESCE(AVG(value),0)::float AS a FROM measurements
     WHERE client_id=$1 AND mtype='steps' AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date`,
    [clientId, periodStart, periodEnd],
  );
  const { rows: workouts } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM workout_logs
     WHERE client_id=$1 AND finished_at IS NOT NULL AND deleted_at IS NULL
       AND logged_on BETWEEN $2::date AND $3::date`,
    [clientId, periodStart, periodEnd],
  );
  const { rows: planN } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM programs WHERE client_id=$1 AND deleted_at IS NULL`,
    [clientId],
  );
  const { rows: weights } = await pool.query(
    `SELECT e.name_he, MAX(s.weight)::float AS w
     FROM workout_log_sets s
     JOIN workout_log_exercises le ON le.id = s.workout_log_exercise_id
     JOIN workout_logs w ON w.id = le.workout_log_id
     JOIN exercises e ON e.id = le.exercise_id
     WHERE w.client_id=$1 AND s.done AND s.weight IS NOT NULL
       AND w.logged_on BETWEEN $2::date AND $3::date
     GROUP BY e.name_he ORDER BY w DESC NULLS LAST LIMIT 6`,
    [clientId, periodStart, periodEnd],
  );
  const { rows: bw } = await pool.query(
    `SELECT value::float AS v, logged_on FROM measurements
     WHERE client_id=$1 AND mtype='weight' AND deleted_at IS NULL
     ORDER BY logged_on DESC LIMIT 20`,
    [clientId],
  );
  const latest = bw[0] ? Number(bw[0].v) : null;
  const weekAgo = bw.find((r) => String(r.logged_on).slice(0, 10) <= periodStart);
  const change = latest != null && weekAgo ? Math.round((latest - Number(weekAgo.v)) * 10) / 10 : null;

  const { rows: girthAreas } = await pool.query(
    `SELECT DISTINCT area FROM measurements
     WHERE client_id=$1 AND mtype='girth' AND area IS NOT NULL AND deleted_at IS NULL`,
    [clientId],
  );
  const girthChanges: Array<{ area: string; from: number; to: number; change: number }> = [];
  for (const g of girthAreas) {
    const { rows: series } = await pool.query(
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
    girthChanges.push({
      area: g.area as string,
      from,
      to,
      change: Math.round((to - from) * 10) / 10,
    });
  }

  const computed = {
    name: cl.name,
    periodStart,
    periodEnd,
    dailyKcal,
    avgKcal,
    targetKcal: Number(cl.target_kcal) || 0,
    avgSteps: Math.round(Number(steps[0]?.a) || 0),
    workoutsDone: workouts[0]?.n ?? 0,
    workoutsPlan: planN[0]?.n ?? 4,
    workingWeights: weights.map((w) => ({ name: w.name_he, weight: Number(w.w) })),
    bodyWeight: latest,
    bodyWeightChange: change,
    girthChanges,
  };

  const { rows: settings } = await pool.query(`SELECT * FROM gym_settings WHERE id=1`);
  const tpl = settings[0]?.summary_template ?? "";
  const sendText = fillTemplate(tpl, computed, "");

  const W = 1080;
  const H = 900;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="#f6f4ef"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="28" fill="#fff" stroke="#e4e0d8"/>
  <text x="540" y="120" text-anchor="middle" font-size="40" font-weight="700" font-family="Arial">${settings[0]?.brand_name || "AVIVFIT"}</text>
  <text x="540" y="180" text-anchor="middle" font-size="28" font-family="Arial">סיכום שבועי · ${computed.name}</text>
  <text x="540" y="230" text-anchor="middle" font-size="22" fill="#5c6570" font-family="Arial">${periodStart} – ${periodEnd}</text>
  <text x="100" y="320" font-size="26" font-family="Arial">קלוריות ממוצע / יעד: ${computed.avgKcal} / ${computed.targetKcal}</text>
  <text x="100" y="380" font-size="26" font-family="Arial">צעדים ממוצע: ${computed.avgSteps}</text>
  <text x="100" y="440" font-size="26" font-family="Arial">אימונים: ${computed.workoutsDone}/${computed.workoutsPlan}</text>
  <text x="100" y="500" font-size="26" font-family="Arial">משקל: ${computed.bodyWeight ?? "—"} (${computed.bodyWeightChange ?? "—"})</text>
</svg>`;

  let png = await sharp(Buffer.from(svg)).png().toBuffer();
  if (settings[0]?.logo_key) {
    try {
      const obj = await s3.send(
        new GetObjectCommand({ Bucket: mediaBucket, Key: settings[0].logo_key }),
      );
      const bytes = await obj.Body?.transformToByteArray();
      if (bytes) {
        const logo = await sharp(Buffer.from(bytes)).resize(96, 96, { fit: "inside" }).png().toBuffer();
        png = await sharp(png).composite([{ input: logo, top: 56, left: 56 }]).png().toBuffer();
      }
    } catch {
      /* no logo */
    }
  }

  const key = `weekly-summaries/${clientId}/${periodStart}.png`;
  await s3.send(
    new PutObjectCommand({
      Bucket: privateBucket,
      Key: key,
      Body: png,
      ContentType: "image/png",
    }),
  );

  await pool.query(
    `DELETE FROM weekly_summaries
     WHERE client_id=$1 AND period_start=$2 AND period_end=$3 AND deleted_at IS NULL`,
    [clientId, periodStart, periodEnd],
  );
  await pool.query(
    `INSERT INTO weekly_summaries (
       client_id, period_start, period_end, computed, image_key, send_text, channel, send_status
     ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,'wa.me','draft')`,
    [clientId, periodStart, periodEnd, JSON.stringify(computed), key, sendText],
  );
  return clientId;
}

async function main() {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const boss = new PgBoss({ connectionString: databaseUrl, application_name: "avivfit-worker" });
  boss.on("error", (err: Error) => console.error("pg-boss", err));
  await boss.start();
  await boss.createQueue("notify");
  await boss.createQueue("cleanup");
  await boss.createQueue("weekly-summary");
  await boss.createQueue("tracking-reminders");

  await boss.work("notify", async ([job]) => {
    const data = job.data as { notificationId?: string; type?: string };
    console.log("[notify]", data.type, data.notificationId);
    if (data.notificationId) {
      await pool.query(`SELECT 1 FROM notifications WHERE id = $1`, [data.notificationId]);
    }
  });

  await boss.work("cleanup", async () => {
    await pool.query(`DELETE FROM auth_otps WHERE expires_at < now() - interval '1 day'`);
    await pool.query(
      `UPDATE invites SET status='expired' WHERE status IN ('sent','opened') AND expires_at < now()`,
    );
    await pool.query(
      `UPDATE memberships SET status='expired'
       WHERE status='active' AND ends_at IS NOT NULL AND ends_at < CURRENT_DATE AND deleted_at IS NULL`,
    );
    // §2 — membership expired → user inactive when no other active membership
    await pool.query(
      `UPDATE users u SET status='inactive'
       FROM clients c
       WHERE c.user_id = u.id
         AND u.role = 'client'
         AND u.status = 'active'
         AND u.deleted_at IS NULL
         AND c.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM memberships m
           WHERE m.client_id = c.id
             AND m.deleted_at IS NULL
             AND m.status = 'active'
             AND (m.ends_at IS NULL OR m.ends_at >= CURRENT_DATE)
         )
         AND EXISTS (
           SELECT 1 FROM memberships m2
           WHERE m2.client_id = c.id AND m2.deleted_at IS NULL AND m2.status = 'expired'
         )`,
    );
    console.log("[cleanup] ran");
  });

  await boss.work("weekly-summary", async ([job]) => {
    const data = job.data as {
      periodStart?: string;
      periodEnd?: string;
      clientId?: string;
    };
    const period = defaultPeriod();
    const start = data.periodStart ?? period.start;
    const end = data.periodEnd ?? period.end;
    console.log("[weekly-summary]", start, end, data.clientId ?? "all-active");

    let clientIds: string[] = [];
    if (data.clientId) {
      clientIds = [data.clientId];
    } else {
      const { rows } = await pool.query(
        `SELECT cl.id FROM clients cl
         JOIN users u ON u.id = cl.user_id
         LEFT JOIN LATERAL (
           SELECT status, ends_at FROM memberships
           WHERE client_id=cl.id AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT 1
         ) m ON true
         WHERE cl.deleted_at IS NULL AND cl.frozen=false AND u.status='active'
           AND m.status='active' AND (m.ends_at IS NULL OR m.ends_at >= CURRENT_DATE)`,
      );
      clientIds = rows.map((r) => r.id as string);
    }

    let n = 0;
    for (const id of clientIds) {
      const done = await computeAndStore(pool, id, start, end);
      if (done) n++;
    }
    console.log("[weekly-summary] stored", n);
  });

  await boss.work("tracking-reminders", async () => {
    const KIND_HE: Record<string, string> = {
      weigh_in: "שקילה",
      nutrition: "תזונה",
      girth: "היקפים",
    };
    const { rows } = await pool.query(
      `SELECT r.*, cl.user_id, u.name
       FROM tracking_reminders r
       JOIN clients cl ON cl.id = r.client_id AND cl.deleted_at IS NULL
       JOIN users u ON u.id = cl.user_id
       WHERE r.enabled AND r.deleted_at IS NULL
         AND r.next_run_at IS NOT NULL AND r.next_run_at <= now()
       ORDER BY r.next_run_at
       LIMIT 100`,
    );
    let n = 0;
    for (const r of rows) {
      const title = `תזכורת ${KIND_HE[r.kind] || ""}`.trim();
      const body =
        r.kind === "weigh_in"
          ? `${r.name}, הגיע הזמן לשקילה. עדכן/י משקל באפליקציה.`
          : r.kind === "girth"
            ? `${r.name}, תזכורת למדידת היקפים.`
            : `${r.name}, אל תשכח/י לתעד את הארוחות היום.`;
      const inserted = await pool.query(
        `INSERT INTO notifications (recipient_user_id, client_id, ntype, title, body, link_entity_type, link_entity_id)
         VALUES ($1,$2,'reminder',$3,$4,'tracking_reminder',$5) RETURNING id`,
        [r.user_id, r.client_id, title, body, r.id],
      );
      await boss.send("notify", {
        notificationId: inserted.rows[0].id,
        type: "reminder",
        userId: r.user_id,
        clientId: r.client_id,
      });

      // Advance next_run_at by cadence
      const next = new Date();
      if (r.cadence === "daily") next.setDate(next.getDate() + 1);
      else if (r.cadence === "biweekly") next.setDate(next.getDate() + 14);
      else if (r.cadence === "monthly") next.setMonth(next.getMonth() + 1);
      else next.setDate(next.getDate() + 7);
      next.setHours(Number(r.hour_local) || 9, 0, 0, 0);

      await pool.query(
        `UPDATE tracking_reminders SET last_sent_at=now(), next_run_at=$2 WHERE id=$1`,
        [r.id, next.toISOString()],
      );
      n++;
    }
    console.log("[tracking-reminders] sent", n);
  });

  await boss.schedule("cleanup", "0 * * * *", {});
  // Sunday 08:00 Israel-ish — use UTC 06:00 as pilot default
  await boss.schedule("weekly-summary", "0 6 * * 0", {});
  // Hourly check for due weigh-in / nutrition reminders
  await boss.schedule("tracking-reminders", "15 * * * *", {});
  console.log("worker ready");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
