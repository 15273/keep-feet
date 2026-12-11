import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { withRls, adminPool } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { writeAudit } from "../services/audit.js";
import {
  computeClientSummary,
  defaultPeriod,
  fillTemplate,
  loadLogoBuffer,
  renderSummaryPng,
  renderAllChartPngs,
  storeSummaryImage,
  storeSummaryCharts,
  summaryImageUrl,
  CHART_BLURBS,
  pilotOpeningMessage,
} from "../services/weekly-summary.js";
import { importMenuCsv, importProgramCsv, normalizeRepDbExercise } from "../services/imports.js";
import { suggestFoodAlternatives } from "../services/food-parse.js";
import { putPublicObject, publicObjectUrl } from "../lib/s3.js";
import { enqueueWeeklySummary } from "../lib/queue.js";
import { generateInviteCode, generateToken } from "../lib/crypto.js";
import { env } from "../config.js";
import { sendInviteEmail } from "../lib/mail.js";

export async function coachPhase2Routes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["coach", "admin"]));

  // —— Invite UI helpers (M3) ——
  app.get("/coach/clients/:id/invite", async (req, reply) => {
    const { id } = req.params as { id: string };
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT i.code, i.token, i.status, i.expires_at, u.name, u.email, u.phone
         FROM invites i
         JOIN clients cl ON cl.id = i.client_id
         JOIN users u ON u.id = cl.user_id
         WHERE i.client_id=$1 AND i.deleted_at IS NULL
         ORDER BY i.created_at DESC LIMIT 1`,
        [id],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "no_invite" };
      }
      const inv = rows[0];
      const link = `${env.publicWebUrl}/#/invite/${inv.token}`;
      const wa = inv.phone
        ? `https://wa.me/${String(inv.phone).replace(/\D/g, "").replace(/^0/, "972")}?text=${encodeURIComponent(`היי ${inv.name}, הזמנה ל-AVIVFIT: ${link} (קוד ${inv.code})`)}`
        : null;
      return { invite: { ...inv, link, whatsappUrl: wa } };
    });
  });

  app.post("/coach/clients/:id/invite/resend", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ sendEmail: z.boolean().default(true) }).parse(req.body ?? {});
    // Refresh invite token
    const code = generateInviteCode();
    const token = generateToken();
    const { rows } = await adminPool.query(
      `UPDATE invites SET code=$2, token=$3, status='sent',
         expires_at = now() + ($4 || ' days')::interval, updated_at=now()
       WHERE id = (
         SELECT id FROM invites WHERE client_id=$1 AND deleted_at IS NULL
         ORDER BY created_at DESC LIMIT 1
       )
       RETURNING *`,
      [id, code, token, String(env.inviteTtlDays)],
    );
    if (!rows.length) {
      // create new invite
      const client = await adminPool.query(
        `SELECT cl.id, u.name, u.email FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
        [id],
      );
      if (!client.rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      await adminPool.query(
        `INSERT INTO invites (client_id, code, token, expires_at, status, invited_by)
         VALUES ($1,$2,$3, now() + ($4 || ' days')::interval, 'sent', $5)`,
        [id, code, token, String(env.inviteTtlDays), req.auth!.userId],
      );
      const link = `${env.publicWebUrl}/#/invite/${token}`;
      if (body.sendEmail) await sendInviteEmail(client.rows[0].email, client.rows[0].name, link, code);
      return { code, token, link };
    }
    const client = await adminPool.query(
      `SELECT u.name, u.email FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
      [id],
    );
    const link = `${env.publicWebUrl}/#/invite/${token}`;
    if (body.sendEmail && client.rows[0]) {
      await sendInviteEmail(client.rows[0].email, client.rows[0].name, link, code);
    }
    await adminPool.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, meta)
       VALUES ($1,'invite.resend','client',$2,$3::jsonb)`,
      [req.auth!.userId, id, JSON.stringify({ code })],
    );
    return { code, token, link };
  });

  // —— Weekly summaries (M16–M20) ——
  app.get("/coach/weekly-summaries", async (req) => {
    const q = z
      .object({
        periodStart: z.string().optional(),
        periodEnd: z.string().optional(),
      })
      .parse(req.query);
    const period = defaultPeriod();
    const start = q.periodStart ?? period.start;
    const end = q.periodEnd ?? period.end;

    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT ws.*, u.name AS client_name, u.phone
         FROM weekly_summaries ws
         JOIN clients cl ON cl.id = ws.client_id
         JOIN users u ON u.id = cl.user_id
         WHERE ws.period_start=$1 AND ws.period_end=$2 AND ws.deleted_at IS NULL
         ORDER BY u.name`,
        [start, end],
      );
      const out = [];
      for (const r of rows) {
        out.push({
          ...r,
          imageUrl: await summaryImageUrl(r.image_key),
        });
      }
      return { periodStart: start, periodEnd: end, summaries: out };
    });
  });

  app.post("/coach/weekly-summaries/generate", async (req) => {
    const body = z
      .object({
        periodStart: z.string().optional(),
        periodEnd: z.string().optional(),
        clientId: z.string().uuid().optional(),
      })
      .parse(req.body ?? {});
    const period = defaultPeriod();
    const start = body.periodStart ?? period.start;
    const end = body.periodEnd ?? period.end;

    // Enqueue background job; also compute synchronously for pilot UX
    await enqueueWeeklySummary({
      periodStart: start,
      periodEnd: end,
      clientId: body.clientId,
      requestedBy: req.auth!.userId,
    }).catch(() => undefined);

    return withRls(req.auth!, async (c) => {
      const { rows: settings } = await c.query(`SELECT * FROM gym_settings WHERE id=1`);
      const tpl = settings[0]?.summary_template;
      const logoBuf = await loadLogoBuffer(settings[0]?.logo_key);

      let clientsQuery = `
        SELECT cl.id FROM clients cl
        JOIN users u ON u.id = cl.user_id
        LEFT JOIN LATERAL (
          SELECT status, ends_at FROM memberships
          WHERE client_id=cl.id AND deleted_at IS NULL
          ORDER BY created_at DESC LIMIT 1
        ) m ON true
        WHERE cl.deleted_at IS NULL AND cl.frozen=false
          AND COALESCE(cl.weekly_summary_enabled, true)=true
          AND u.status='active'
          AND (m.status = 'active')
          AND (m.ends_at IS NULL OR m.ends_at >= CURRENT_DATE)
      `;
      const params: string[] = [];
      if (body.clientId) {
        clientsQuery += ` AND cl.id=$1`;
        params.push(body.clientId);
      }
      const { rows: clients } = await c.query(clientsQuery, params);

      const created = [];
      for (const cl of clients) {
        const computed = await computeClientSummary(c, cl.id, start, end);
        if (!computed) continue;
        const sendText = fillTemplate(tpl, computed, "");
        let imageKey: string | null = null;
        let chartKeys: Record<string, string | null> = {};
        try {
          const charts = await renderAllChartPngs(computed);
          chartKeys = await storeSummaryCharts(cl.id, start, charts);
          const png = await renderSummaryPng(computed, {
            logoBuf,
            brand: settings[0]?.brand_name || "AVIVFIT",
          });
          imageKey = await storeSummaryImage(cl.id, start, png);
        } catch (err) {
          req.log?.warn?.({ err, clientId: cl.id }, "weekly summary png/s3 failed — saving text only");
        }
        await c.query(
          `DELETE FROM weekly_summaries
           WHERE client_id=$1 AND period_start=$2 AND period_end=$3 AND deleted_at IS NULL`,
          [cl.id, start, end],
        );
        const { rows } = await c.query(
          `INSERT INTO weekly_summaries (
             client_id, period_start, period_end, computed, image_key, chart_images,
             send_text, channel, send_status, is_partial, logged_days
           ) VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7,'wa.me','draft',$8,$9)
           RETURNING *`,
          [
            cl.id,
            start,
            end,
            JSON.stringify(computed),
            imageKey,
            JSON.stringify(chartKeys),
            sendText,
            computed.isPartial,
            computed.loggedDays,
          ],
        );
        const summary = rows[0];
        const chartUrls: Record<string, string | null> = {};
        for (const [k, key] of Object.entries(chartKeys)) {
          chartUrls[k] = await summaryImageUrl(key);
        }
        created.push({
          ...summary,
          imageUrl: await summaryImageUrl(imageKey),
          chartUrls,
          blurbs: CHART_BLURBS,
          openingMessage: pilotOpeningMessage(computed),
        });
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "weekly_summary.generate",
        entityType: "weekly_summaries",
        meta: { count: created.length, start, end },
      });
      return { periodStart: start, periodEnd: end, summaries: created };
    });
  });

  app.patch("/coach/weekly-summaries/:id", async (req) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({
        note: z.string().optional(),
        sendText: z.string().optional(),
      })
      .parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(`SELECT * FROM weekly_summaries WHERE id=$1`, [id]);
      if (!rows.length) return { error: "not_found" };
      let text = body.sendText;
      if (body.note !== undefined && !text) {
        const { rows: settings } = await c.query(`SELECT summary_template FROM gym_settings WHERE id=1`);
        text = fillTemplate(
          settings[0].summary_template,
          rows[0].computed as never,
          body.note,
        );
      }
      await c.query(
        `UPDATE weekly_summaries SET
           send_text = COALESCE($2, send_text),
           computed = CASE WHEN $3::text IS NULL THEN computed
             ELSE jsonb_set(computed, '{note}', to_jsonb($3::text)) END
         WHERE id=$1`,
        [id, text ?? null, body.note ?? null],
      );
      const { rows: updated } = await c.query(`SELECT * FROM weekly_summaries WHERE id=$1`, [id]);
      return { summary: updated[0] };
    });
  });

  app.post("/coach/weekly-summaries/send-all", async (req) => {
    const body = z
      .object({
        periodStart: z.string().optional(),
        periodEnd: z.string().optional(),
      })
      .parse(req.body ?? {});
    const period = defaultPeriod();
    const start = body.periodStart ?? period.start;
    const end = body.periodEnd ?? period.end;

    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT ws.id, ws.send_text, ws.computed, u.name, u.phone, cl.id AS client_id,
                m.status AS membership_status, m.ends_at, cl.frozen
         FROM weekly_summaries ws
         JOIN clients cl ON cl.id = ws.client_id
         JOIN users u ON u.id = cl.user_id
         LEFT JOIN LATERAL (
           SELECT status, ends_at FROM memberships
           WHERE client_id=cl.id AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT 1
         ) m ON true
         WHERE ws.period_start=$1 AND ws.period_end=$2 AND ws.deleted_at IS NULL
           AND cl.frozen=false
           AND COALESCE(cl.weekly_summary_enabled, true)=true
           AND m.status='active'
           AND (m.ends_at IS NULL OR m.ends_at >= CURRENT_DATE)
           AND u.phone IS NOT NULL
         ORDER BY u.name`,
        [start, end],
      );

      const links = rows.map((r) => {
        const phone = String(r.phone).replace(/\D/g, "").replace(/^0/, "972");
        const opening =
          r.computed && typeof r.computed === "object"
            ? pilotOpeningMessage(r.computed as never)
            : "";
        const text = [opening, r.send_text || ""].filter(Boolean).join("\n\n");
        return {
          summaryId: r.id,
          clientId: r.client_id,
          name: r.name,
          phone: r.phone,
          selected: true,
          url: `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
          blurbs: CHART_BLURBS,
        };
      });

      if (rows.length) {
        await c.query(
          `UPDATE weekly_summaries SET send_status='ready', channel='wa.me'
           WHERE id = ANY($1::uuid[])`,
          [rows.map((r) => r.id)],
        );
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "weekly_summary.send_all",
        entityType: "weekly_summaries",
        meta: { count: links.length, start, end },
      });
      return {
        message:
          "פתח את קישורי WhatsApp אחד אחרי השני (MVP). לקוחות לא פעילים לא נכללו.",
        links,
      };
    });
  });

  // —— Food alternatives (M11) ——
  app.get("/coach/foods/suggest-alternatives", async (req) => {
    const q = z
      .object({
        kcal: z.coerce.number(),
        protein: z.coerce.number().default(0),
        carbs: z.coerce.number().default(0),
        fat: z.coerce.number().default(0),
        qtyG: z.coerce.number().default(100),
        excludeName: z.string().optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, unit_name, unit_grams
         FROM foods WHERE deleted_at IS NULL AND owner_type='central'`,
      );
      const suggestions = suggestFoodAlternatives(
        { kcal: q.kcal, protein: q.protein, carbs: q.carbs, fat: q.fat },
        rows,
        { qtyG: q.qtyG, excludeName: q.excludeName, limit: 8 },
      );
      return { suggestions };
    });
  });

  // —— Imports (M7, M10, M12) ——
  app.post("/coach/import/program", async (req, reply) => {
    const mp = await req.file();
    if (!mp) return reply.code(400).send({ error: "file_required" });
    const clientId =
      (mp.fields as Record<string, { value?: string }>)?.clientId?.value ||
      (req.query as { clientId?: string }).clientId;
    if (!clientId) return reply.code(400).send({ error: "clientId_required" });
    const name =
      (mp.fields as Record<string, { value?: string }>)?.name?.value || "תוכנית מיובאת";
    const buf = await mp.toBuffer();
    const text = buf.toString("utf8");
    return withRls(req.auth!, async (c) => {
      const result = await importProgramCsv(c, {
        clientId,
        name,
        csv: text,
        actorUserId: req.auth!.userId,
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "import.program",
        entityType: "client",
        entityId: clientId,
        meta: result,
      });
      return result;
    });
  });

  app.post("/coach/import/menu", async (req, reply) => {
    const mp = await req.file();
    if (!mp) return reply.code(400).send({ error: "file_required" });
    const clientId =
      (mp.fields as Record<string, { value?: string }>)?.clientId?.value ||
      (req.query as { clientId?: string }).clientId;
    if (!clientId) return reply.code(400).send({ error: "clientId_required" });
    const buf = await mp.toBuffer();
    return withRls(req.auth!, async (c) => {
      const result = await importMenuCsv(c, {
        clientId,
        csv: buf.toString("utf8"),
      });
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "import.menu",
        entityType: "client",
        entityId: clientId,
        meta: result,
      });
      return result;
    });
  });

  app.post("/coach/import/exercises", async (req, reply) => {
    // Multipart: exercises.json + optional image files (start/peak)
    const parts = req.parts();
    let exercisesJson: unknown = null;
    const images = new Map<string, { buf: Buffer; type: string }>();

    for await (const part of parts) {
      if (part.type === "file") {
        const buf = await part.toBuffer();
        if (part.fieldname === "exercises" || part.filename.endsWith(".json")) {
          exercisesJson = JSON.parse(buf.toString("utf8"));
        } else {
          const rel = (part as { filename: string }).filename;
          images.set(rel, { buf, type: part.mimetype || "image/jpeg" });
          images.set(rel.split("/").pop()!, { buf, type: part.mimetype || "image/jpeg" });
        }
      }
    }
    if (!exercisesJson) return reply.code(400).send({ error: "exercises_json_required" });

    const arr = Array.isArray(exercisesJson)
      ? exercisesJson
      : ((exercisesJson as { exercises?: unknown[] }).exercises ?? []);

    return withRls(req.auth!, async (c) => {
      let n = 0;
      for (let i = 0; i < arr.length; i++) {
        const norm = normalizeRepDbExercise(arr[i] as Record<string, unknown>, i);
        let startKey: string | null = null;
        let peakKey: string | null = null;
        const findImg = (p: string | null) => {
          if (!p) return null;
          const q = String(p).replace(/^\.?\//, "");
          return (
            images.get(q) ||
            images.get(q.split("/").pop()!) ||
            [...images.entries()].find(([k]) => k.endsWith("/" + q) || k.endsWith(q))?.[1] ||
            null
          );
        };
        const a = findImg(norm.startPath);
        const b = findImg(norm.peakPath) || a;
        if (a) {
          startKey = `exercises/${norm.code}/start.jpg`;
          await putPublicObject(startKey, a.buf, a.type);
        }
        if (b) {
          peakKey = `exercises/${norm.code}/peak.jpg`;
          await putPublicObject(peakKey, b.buf, b.type);
        }
        if (!a && images.size) continue; // require matching image when folder provided
        await c.query(
          `INSERT INTO exercises (
             code, name_he, name_en, muscle_group, equipment, instructions,
             media_start_key, media_peak_key, anim_key, default_sets, default_reps, default_rest_sec,
             default_weight, bodyweight, source, credit, active
           ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,3,'10-12',60,$10,$11,$12,$13,true)
           ON CONFLICT (code) DO UPDATE SET
             name_he=EXCLUDED.name_he, name_en=EXCLUDED.name_en,
             muscle_group=EXCLUDED.muscle_group, equipment=EXCLUDED.equipment,
             instructions=EXCLUDED.instructions,
             media_start_key=COALESCE(EXCLUDED.media_start_key, exercises.media_start_key),
             media_peak_key=COALESCE(EXCLUDED.media_peak_key, exercises.media_peak_key),
             source=EXCLUDED.source, credit=EXCLUDED.credit, updated_at=now()`,
          [
            norm.code,
            norm.name_he,
            norm.name_en,
            norm.muscle_group,
            norm.equipment,
            JSON.stringify(norm.instructions),
            startKey,
            peakKey,
            startKey && peakKey ? `flip:${norm.code}` : startKey ? `img:${norm.code}` : null,
            norm.bodyweight ? 0 : 20,
            norm.bodyweight,
            norm.source,
            norm.credit,
          ],
        );
        n++;
      }
      // same-muscle alternatives
      await c.query(`
        INSERT INTO exercise_alternatives (exercise_id, alternative_id)
        SELECT e1.id, e2.id
        FROM exercises e1
        JOIN exercises e2 ON e1.muscle_group = e2.muscle_group AND e1.id <> e2.id
        WHERE e1.source='RepDB' AND e2.source='RepDB'
        ON CONFLICT DO NOTHING
      `);
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "import.exercises",
        entityType: "exercises",
        meta: { count: n },
      });
      return {
        imported: n,
        credit: "Exercise data by RepDB (repdb.co)",
        message: "ייבוא הושלם. הקרדיט יוצג בכל מקום שבו מופיעות תמונות התרגיל.",
      };
    });
  });

  app.get("/coach/exercises", async (req) => {
    const q = z
      .object({
        q: z.string().optional(),
        muscle: z.string().optional(),
        equipment: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(500).optional(),
      })
      .parse(req.query);
    return withRls(req.auth!, async (c) => {
      const term = (q.q || "").trim();
      const { rows } = await c.query(
        `SELECT id, code, name_he, name_en, muscle_group, equipment, media_start_key, media_peak_key,
                source, credit, bodyweight, default_sets, default_reps, default_rest_sec,
                anim_key, primary_muscles, secondary_muscles, category, oed_id, media_webp_key
         FROM exercises
         WHERE deleted_at IS NULL AND active
           AND (
             $1::text IS NULL OR $1 = ''
             OR name_he ILIKE '%'||$1||'%' OR name_en ILIKE '%'||$1||'%'
             OR name_he % $1
           )
           AND ($2::text IS NULL OR $2 = '' OR $2 = 'הכל' OR muscle_group=$2)
           AND ($3::text IS NULL OR $3 = '' OR $3 = 'הכל' OR equipment=$3)
         ORDER BY
           CASE WHEN $1::text IS NULL OR $1 = '' THEN 0 WHEN name_he ILIKE $1||'%' THEN 0 ELSE 1 END,
           name_he
         LIMIT $4`,
        [term || null, q.muscle ?? null, q.equipment ?? null, q.limit ?? 400],
      );
      return {
        exercises: rows.map((e) => ({
          ...e,
          mediaStartUrl: e.media_start_key ? publicObjectUrl(e.media_start_key) : null,
          mediaPeakUrl: e.media_peak_key ? publicObjectUrl(e.media_peak_key) : null,
          mediaWebpUrl: e.media_webp_key
            ? e.media_webp_key.startsWith("/")
              ? e.media_webp_key
              : `/media/${e.media_webp_key}`
            : e.oed_id
              ? `/media/exercises/oed/${e.oed_id}.webp`
              : null,
          credit:
            e.credit ||
            (e.source === "RepDB"
              ? "Exercise data by RepDB (repdb.co)"
              : e.source === "oed"
                ? "Open Exercises Dataset by Laurent Wu, CC BY 4.0"
                : null),
        })),
      };
    });
  });

  void randomUUID;
}
