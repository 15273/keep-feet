/**
 * AVIVFIT v1.0 MVP gap closures: dashboard KPIs, tags, folders, billing metrics,
 * ICS feed, membership freeze, client weekly summary, notification prefs.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { withRls, adminPool } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { writeAudit } from "../services/audit.js";
import {
  freezeMembership,
  extendMembership,
  addPunchEntries,
  getActiveMembership,
} from "../services/membership.js";
import {
  computeClientSummary,
  defaultPeriod,
  weekBoundsFor,
  fillTemplate,
  loadLogoBuffer,
  renderSummaryPng,
  renderAllChartPngs,
  storeSummaryImage,
  storeSummaryCharts,
  summaryImageUrl,
  pilotOpeningMessage,
  CHART_BLURBS,
  type ChartKind,
} from "../services/weekly-summary.js";
import { formatDateInJerusalem, todayInJerusalem } from "../lib/time.js";
import { env } from "../config.js";
import { BUSINESS_PREF_KEYS } from "@avivfit/shared";

function requireClientId(req: { auth?: { clientId: string | null } }) {
  if (!req.auth?.clientId) throw Object.assign(new Error("not a client"), { statusCode: 403 });
  return req.auth.clientId;
}

async function enhanceSummaryPayload(
  row: Record<string, unknown>,
  computed?: Record<string, unknown> | null,
) {
  const chartKeys = (row.chart_images as Record<string, string | null>) || {};
  const chartUrls: Record<string, string | null> = {};
  for (const [k, key] of Object.entries(chartKeys)) {
    chartUrls[k] = await summaryImageUrl(key);
  }
  return {
    ...row,
    computed: computed ?? row.computed,
    imageUrl: await summaryImageUrl((row.image_key as string) || null),
    chartUrls,
    blurbs: CHART_BLURBS,
    openingMessage: computed
      ? pilotOpeningMessage(computed as never)
      : pilotOpeningMessage(row.computed as never),
  };
}

export async function mvpV1Routes(app: FastifyInstance) {
  // —— Public ICS feed (1-way Google Calendar sync) ——
  app.get("/public/calendar.ics", async (req, reply) => {
    const token = String((req.query as { token?: string }).token || "");
    const { rows: settings } = await adminPool.query(
      `SELECT ics_token, brand_name FROM gym_settings WHERE id=1`,
    );
    if (!token || !settings[0]?.ics_token || settings[0].ics_token !== token) {
      reply.code(403);
      return reply.send("Forbidden");
    }
    const from = todayInJerusalem();
    const { rows: classes } = await adminPool.query(
      `SELECT class_date, starts_at, class_type, coach_name, capacity, cancelled
       FROM classes
       WHERE deleted_at IS NULL AND class_date >= $1::date
         AND class_date <= ($1::date + 60)
       ORDER BY class_date, starts_at`,
      [from],
    );
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      `PRODID:-//${settings[0].brand_name || "AVIVFIT"}//HE`,
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
    ];
    for (const cl of classes) {
      if (cl.cancelled) continue;
      const d = formatDateInJerusalem(cl.class_date).replace(/-/g, "");
      const t = String(cl.starts_at).replace(/:/g, "").slice(0, 6);
      const uid = `${d}-${t}-${String(cl.class_type).replace(/\s/g, "")}@avivfit`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTART;TZID=Asia/Jerusalem:${d}T${t}`,
        `SUMMARY:${cl.class_type} · ${cl.coach_name}`,
        `DESCRIPTION:קיבולת ${cl.capacity}`,
        "END:VEVENT",
      );
    }
    lines.push("END:VCALENDAR");
    reply.header("Content-Type", "text/calendar; charset=utf-8");
    reply.header("Content-Disposition", 'attachment; filename="avivfit.ics"');
    return reply.send(lines.join("\r\n"));
  });

  // —— Admin / coach dashboard KPIs ——
  app.register(async (scoped) => {
    scoped.addHook("preHandler", requireAuth(["coach", "admin"]));

    scoped.get("/coach/dashboard", async (req) => {
      return withRls(req.auth!, async (c) => {
        const today = todayInJerusalem();
        const { rows: clients } = await c.query(
          `SELECT cl.id, cl.frozen, cl.tags, cl.target_kcal, cl.birth_date,
                  u.name, u.phone, u.status AS user_status,
                  m.status AS membership_status, m.ends_at, m.entries_left,
                  p.name AS plan_name, p.kind AS plan_kind
           FROM clients cl
           JOIN users u ON u.id = cl.user_id
           LEFT JOIN LATERAL (
             SELECT * FROM memberships WHERE client_id=cl.id AND deleted_at IS NULL
             ORDER BY created_at DESC LIMIT 1
           ) m ON true
           LEFT JOIN plans p ON p.id = m.plan_id
           WHERE cl.deleted_at IS NULL`,
        );

        const active = clients.filter(
          (r) =>
            !r.frozen &&
            r.membership_status === "active" &&
            (!r.ends_at || formatDateInJerusalem(r.ends_at) >= today),
        );
        const expiring = active.filter((r) => {
          if (!r.ends_at) return false;
          const end = formatDateInJerusalem(r.ends_at);
          const lim = new Date(today + "T12:00:00Z");
          lim.setUTCDate(lim.getUTCDate() + 14);
          return end <= lim.toISOString().slice(0, 10) && end >= today;
        });

        const { rows: overKcal } = await c.query(
          `SELECT DISTINCT fl.client_id
           FROM (
             SELECT client_id, SUM(kcal) AS k FROM food_logs
             WHERE eaten AND deleted_at IS NULL AND logged_on = CURRENT_DATE
             GROUP BY client_id
           ) fl
           JOIN clients cl ON cl.id = fl.client_id
           WHERE cl.target_kcal IS NOT NULL AND fl.k > cl.target_kcal * 1.1`,
        );

        const { rows: trained } = await c.query(
          `SELECT DISTINCT client_id FROM workout_logs
           WHERE finished_at IS NOT NULL AND deleted_at IS NULL
             AND logged_on >= (CURRENT_DATE - EXTRACT(DOW FROM CURRENT_DATE)::int)::date`,
        );
        const trainedSet = new Set(trained.map((r) => r.client_id));
        const noTrain = active.filter((r) => !trainedSet.has(r.id));

        const monthStart = today.slice(0, 8) + "01";
        const { rows: charges } = await c.query(
          `SELECT COALESCE(SUM(amount_ils) FILTER (WHERE status='paid'),0)::float AS paid,
                  COALESCE(SUM(amount_ils) FILTER (WHERE status='recorded'),0)::float AS pending,
                  COUNT(*) FILTER (WHERE status='recorded')::int AS pending_n
           FROM orders
           WHERE deleted_at IS NULL AND created_at >= $1::date`,
          [monthStart],
        );
        const { rows: debts } = await c.query(
          `SELECT COUNT(*)::int AS n, COALESCE(SUM(amount_ils),0)::float AS amount
           FROM orders WHERE deleted_at IS NULL AND status='recorded'`,
        );

        const { rows: activity } = await c.query(
          `SELECT n.id, n.ntype AS type, n.title, n.body, n.created_at, n.read_at, n.client_id, u.name AS client_name
           FROM notifications n
           LEFT JOIN clients cl ON cl.id = n.client_id
           LEFT JOIN users u ON u.id = cl.user_id
           WHERE n.deleted_at IS NULL
           ORDER BY n.created_at DESC LIMIT 30`,
        );

        const { rows: birthdays } = await c.query(
          `SELECT cl.id, u.name, cl.birth_date
           FROM clients cl
           JOIN users u ON u.id = cl.user_id
           WHERE cl.deleted_at IS NULL AND cl.birth_date IS NOT NULL
           ORDER BY
             ((EXTRACT(MONTH FROM cl.birth_date)::int * 100 + EXTRACT(DAY FROM cl.birth_date)::int)
               - (EXTRACT(MONTH FROM CURRENT_DATE)::int * 100 + EXTRACT(DAY FROM CURRENT_DATE)::int) + 1232) % 1232
           LIMIT 10`,
        );

        const { rows: absences } = await c.query(
          `SELECT b.id, u.name AS client_name, cl.class_date, cl.starts_at, cl.class_type
           FROM bookings b
           JOIN classes cl ON cl.id = b.class_id
           JOIN clients c2 ON c2.id = b.client_id
           JOIN users u ON u.id = c2.user_id
           WHERE b.status='no_show' AND b.deleted_at IS NULL
             AND cl.class_date >= CURRENT_DATE - 14
           ORDER BY cl.class_date DESC LIMIT 20`,
        );

        const revenue = Number(charges[0]?.paid) || 0;
        const pendingAmt = Number(charges[0]?.pending) || Number(debts[0]?.amount) || 0;
        const collectionRate =
          revenue + pendingAmt > 0 ? Math.round((revenue / (revenue + pendingAmt)) * 100) : 100;

        return {
          tiles: [
            { id: "active", label: "לקוחות פעילים", value: active.length, filter: "all" },
            {
              id: "expiring",
              label: "מנויים לסיום",
              value: expiring.length,
              filter: "membership",
              hint: "14 ימים",
            },
            {
              id: "over_kcal",
              label: "חרגו מיעד הקלוריות",
              value: overKcal.length,
              filter: "over",
            },
            {
              id: "notrain",
              label: "לא התאמנו השבוע",
              value: noTrain.length,
              filter: "notrain",
            },
            {
              id: "charges",
              label: "חיובים החודש",
              value: Math.round(revenue),
              filter: "billing",
            },
            {
              id: "debts",
              label: "חובות פתוחים",
              value: debts[0]?.n ?? 0,
              amount: pendingAmt,
              filter: "debts",
            },
          ],
          metrics: {
            revenue,
            pending: pendingAmt,
            collectionRate,
          },
          activity,
          birthdays: birthdays.map((b) => ({
            clientId: b.id,
            name: b.name,
            birthDate: b.birth_date,
          })),
          absences,
          googleCalendarUrl: null as string | null,
        };
      });
    });

    scoped.get("/coach/billing", async (req) => {
      return withRls(req.auth!, async (c) => {
        const { rows: orders } = await c.query(
          `SELECT o.*, u.name AS client_name, u.phone
           FROM orders o
           JOIN clients cl ON cl.id = o.client_id
           JOIN users u ON u.id = cl.user_id
           WHERE o.deleted_at IS NULL
           ORDER BY o.created_at DESC LIMIT 100`,
        );
        const { rows: debts } = await c.query(
          `SELECT o.*, u.name AS client_name
           FROM orders o
           JOIN clients cl ON cl.id = o.client_id
           JOIN users u ON u.id = cl.user_id
           WHERE o.deleted_at IS NULL AND o.status='recorded'
           ORDER BY o.created_at`,
        );
        const monthStart = todayInJerusalem().slice(0, 8) + "01";
        const { rows: m } = await c.query(
          `SELECT
             COALESCE(SUM(amount_ils) FILTER (WHERE status='paid'),0)::float AS revenue,
             COALESCE(SUM(amount_ils) FILTER (WHERE status='recorded'),0)::float AS pending
           FROM orders WHERE deleted_at IS NULL AND created_at >= $1::date`,
          [monthStart],
        );
        const revenue = Number(m[0]?.revenue) || 0;
        const pending = Number(m[0]?.pending) || 0;
        return {
          orders,
          debts,
          metrics: {
            revenue,
            pending,
            collectionRate:
              revenue + pending > 0 ? Math.round((revenue / (revenue + pending)) * 100) : 100,
          },
        };
      });
    });

    scoped.post("/coach/billing/:orderId/record-payment", async (req) => {
      const { orderId } = req.params as { orderId: string };
      const body = z
        .object({
          amountIls: z.number().positive().optional(),
          note: z.string().optional(),
        })
        .parse(req.body ?? {});
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE orders SET status='paid', updated_at=now() WHERE id=$1 RETURNING *`,
          [orderId],
        );
        if (!rows.length) return { error: "not_found" };
        await c.query(
          `INSERT INTO payments (order_id, amount_ils, status, processor, invoice_ref)
           VALUES ($1,$2,'recorded','manual',$3)`,
          [
            orderId,
            body.amountIls ?? rows[0].amount_ils,
            body.note ?? `manual:${req.auth!.userId}`,
          ],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "billing.record_payment",
          entityType: "order",
          entityId: orderId,
          meta: body as Record<string, unknown>,
        });
        return { order: rows[0] };
      });
    });

    // —— Client tags ——
    scoped.patch("/coach/clients/:id/tags", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ tags: z.array(z.string().min(1).max(40)).max(20) }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE clients SET tags=$2::text[] WHERE id=$1 AND deleted_at IS NULL RETURNING id, tags`,
          [id, body.tags],
        );
        return { client: rows[0] };
      });
    });

    scoped.patch("/coach/clients/:id/weekly-summary-enabled", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ enabled: z.boolean() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE clients SET weekly_summary_enabled=$2 WHERE id=$1 RETURNING id, weekly_summary_enabled`,
          [id, body.enabled],
        );
        return { client: rows[0] };
      });
    });

    scoped.patch("/coach/clients/:id/birth-date", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ birthDate: z.string().nullable() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE clients SET birth_date=$2::date WHERE id=$1 RETURNING id, birth_date`,
          [id, body.birthDate],
        );
        return { client: rows[0] };
      });
    });

    // —— Membership freeze / extend / entries ——
    scoped.post("/coach/clients/:id/membership/freeze", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ freeze: z.boolean() }).parse(req.body ?? { freeze: true });
      return withRls(req.auth!, async (c) => {
        return freezeMembership(c, {
          clientId: id,
          actorUserId: req.auth!.userId,
          freeze: body.freeze,
        });
      });
    });

    scoped.post("/coach/clients/:id/membership/extend", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ days: z.number().int().min(1).max(365).default(30) }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const membership = await extendMembership(c, {
          clientId: id,
          actorUserId: req.auth!.userId,
          days: body.days,
        });
        return { membership };
      });
    });

    scoped.post("/coach/clients/:id/membership/add-entry", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ entries: z.number().int().min(1).max(50).default(1) }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const membership = await addPunchEntries(c, {
          clientId: id,
          actorUserId: req.auth!.userId,
          entries: body.entries,
        });
        return { membership };
      });
    });

    // —— Library folders ——
    scoped.get("/coach/library/folders", async (req) => {
      const q = z.object({ kind: z.enum(["workout", "menu"]) }).parse(req.query);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `SELECT * FROM library_folders WHERE kind=$1 AND deleted_at IS NULL ORDER BY sort_order, name`,
          [q.kind],
        );
        return { folders: rows };
      });
    });

    scoped.post("/coach/library/folders", async (req) => {
      const body = z
        .object({
          kind: z.enum(["workout", "menu"]),
          name: z.string().min(1).max(80),
          sortOrder: z.number().int().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO library_folders (kind, name, sort_order, created_by)
           VALUES ($1,$2,COALESCE($3,0),$4) RETURNING *`,
          [body.kind, body.name, body.sortOrder ?? 0, req.auth!.userId],
        );
        return { folder: rows[0] };
      });
    });

    scoped.patch("/coach/library/folders/:id", async (req) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({ name: z.string().optional(), sortOrder: z.number().int().optional() })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE library_folders SET
             name = COALESCE($2, name),
             sort_order = COALESCE($3, sort_order)
           WHERE id=$1 RETURNING *`,
          [id, body.name ?? null, body.sortOrder ?? null],
        );
        return { folder: rows[0] };
      });
    });

    scoped.post("/coach/templates/:id/move-folder", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ folderId: z.string().uuid().nullable() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE workout_templates SET folder_id=$2 WHERE id=$1 RETURNING id, folder_id, name`,
          [id, body.folderId],
        );
        return { template: rows[0] };
      });
    });

    scoped.post("/coach/menus/:id/move-folder", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ folderId: z.string().uuid().nullable() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE menus SET folder_id=$2 WHERE id=$1 RETURNING id, folder_id, name`,
          [id, body.folderId],
        );
        return { menu: rows[0] };
      });
    });

    // —— Weekly summary: one client + bulk queue with deselection ——
    scoped.post("/coach/clients/:id/weekly-summary", async (req) => {
      const { id } = req.params as { id: string };
      const body = z
        .object({
          periodStart: z.string().optional(),
          periodEnd: z.string().optional(),
          allowPilotSelf: z.boolean().optional(),
        })
        .parse(req.body ?? {});
      const period = defaultPeriod();
      const start = body.periodStart ?? period.start;
      const end = body.periodEnd ?? period.end;
      const t0 = Date.now();

      return withRls(req.auth!, async (c) => {
        const { rows: settings } = await c.query(`SELECT * FROM gym_settings WHERE id=1`);
        const computed = await computeClientSummary(c, id, start, end, {
          allowInactive: !!body.allowPilotSelf,
        });
        if (!computed) return { error: "skipped", message: "לקוח לא פעיל או סיכום כבוי" };

        const logoBuf = await loadLogoBuffer(settings[0]?.logo_key);
        const charts = await renderAllChartPngs(computed);
        const chartKeys = await storeSummaryCharts(id, start, charts);
        let imageKey: string | null = null;
        try {
          const cover = await renderSummaryPng(computed, {
            logoBuf,
            brand: settings[0]?.brand_name || "AVIVFIT",
          });
          imageKey = await storeSummaryImage(id, start, cover);
        } catch {
          imageKey = chartKeys.calories;
        }
        const sendText = fillTemplate(settings[0]?.summary_template || "", computed, "");
        await c.query(
          `DELETE FROM weekly_summaries
           WHERE client_id=$1 AND period_start=$2 AND period_end=$3 AND deleted_at IS NULL`,
          [id, start, end],
        );
        const { rows } = await c.query(
          `INSERT INTO weekly_summaries (
             client_id, period_start, period_end, computed, image_key, chart_images,
             send_text, channel, send_status, is_partial, logged_days
           ) VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7,'wa.me','draft',$8,$9)
           RETURNING *`,
          [
            id,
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
        const elapsedMs = Date.now() - t0;
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "weekly_summary.generate_one",
          entityType: "weekly_summaries",
          entityId: rows[0].id,
          meta: { elapsedMs, clientId: id },
        });
        return {
          elapsedMs,
          summary: await enhanceSummaryPayload(rows[0], computed as never),
        };
      });
    });

    scoped.post("/coach/weekly-summaries/queue", async (req) => {
      const body = z
        .object({
          periodStart: z.string().optional(),
          periodEnd: z.string().optional(),
          clientIds: z.array(z.string().uuid()).optional(),
          excludeClientIds: z.array(z.string().uuid()).optional(),
          requirePilotOk: z.boolean().optional(),
        })
        .parse(req.body ?? {});
      const period = defaultPeriod();
      const start = body.periodStart ?? period.start;
      const end = body.periodEnd ?? period.end;

      return withRls(req.auth!, async (c) => {
        const { rows: settings } = await c.query(`SELECT * FROM gym_settings WHERE id=1`);
        if (settings[0]?.summary_pilot_only && body.requirePilotOk !== false) {
          // Soft gate: still allow queue but flag pilot mode
        }
        const { rows: clients } = await c.query(
          `SELECT cl.id, u.name, u.phone, cl.weekly_summary_enabled, cl.frozen,
                  m.status AS membership_status, m.ends_at
           FROM clients cl
           JOIN users u ON u.id = cl.user_id
           LEFT JOIN LATERAL (
             SELECT status, ends_at FROM memberships
             WHERE client_id=cl.id AND deleted_at IS NULL
             ORDER BY created_at DESC LIMIT 1
           ) m ON true
           WHERE cl.deleted_at IS NULL
             AND cl.frozen=false
             AND cl.weekly_summary_enabled=true
             AND u.status='active'
             AND m.status='active'
             AND (m.ends_at IS NULL OR m.ends_at >= CURRENT_DATE)`,
        );
        let list = clients;
        if (body.clientIds?.length) {
          const set = new Set(body.clientIds);
          list = list.filter((r) => set.has(r.id));
        }
        if (body.excludeClientIds?.length) {
          const set = new Set(body.excludeClientIds);
          list = list.filter((r) => !set.has(r.id));
        }

        const queue = [];
        for (const cl of list) {
          const computed = await computeClientSummary(c, cl.id, start, end);
          if (!computed) continue;
          const charts = await renderAllChartPngs(computed);
          const chartKeys = await storeSummaryCharts(cl.id, start, charts);
          const cover = await renderSummaryPng(computed, {
            brand: settings[0]?.brand_name || "AVIVFIT",
          });
          const imageKey = await storeSummaryImage(cl.id, start, cover);
          const sendText = fillTemplate(settings[0]?.summary_template || "", computed, "");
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
          const phone = cl.phone
            ? String(cl.phone).replace(/\D/g, "").replace(/^0/, "972")
            : null;
          const waUrl = phone
            ? `https://wa.me/${phone}?text=${encodeURIComponent(pilotOpeningMessage(computed) + "\n\n" + sendText)}`
            : null;
          const { rows: sendRows } = await c.query(
            `INSERT INTO weekly_summary_sends (
               weekly_summary_id, client_id, channel, status, wa_url, actor_user_id
             ) VALUES ($1,$2,'wa.me','queued',$3,$4) RETURNING *`,
            [rows[0].id, cl.id, waUrl, req.auth!.userId],
          );
          queue.push({
            clientId: cl.id,
            name: cl.name,
            phone: cl.phone,
            summaryId: rows[0].id,
            sendId: sendRows[0].id,
            waUrl,
            selected: true,
            isPartial: computed.isPartial,
            chartUrls: Object.fromEntries(
              await Promise.all(
                Object.entries(chartKeys).map(async ([k, key]) => [k, await summaryImageUrl(key)]),
              ),
            ),
            blurbs: CHART_BLURBS,
            openingMessage: pilotOpeningMessage(computed),
          });
        }
        return {
          periodStart: start,
          periodEnd: end,
          message: "תור שליחה מוכן. ניתן לבטל סימון לקוחות לפני פתיחת קישורי WhatsApp.",
          queue,
          pilotMode: !!settings[0]?.summary_pilot_only,
        };
      });
    });

    scoped.post("/coach/weekly-summaries/queue/send", async (req) => {
      const body = z
        .object({
          sendIds: z.array(z.string().uuid()),
          skipIds: z.array(z.string().uuid()).optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const skip = new Set(body.skipIds ?? []);
        const links = [];
        for (const sendId of body.sendIds) {
          if (skip.has(sendId)) {
            await c.query(
              `UPDATE weekly_summary_sends SET status='skipped' WHERE id=$1`,
              [sendId],
            );
            continue;
          }
          const { rows } = await c.query(
            `UPDATE weekly_summary_sends SET status='opened' WHERE id=$1 RETURNING *`,
            [sendId],
          );
          if (!rows.length) continue;
          await c.query(
            `UPDATE weekly_summaries SET send_status='ready', delivered_at=now()
             WHERE id=$1`,
            [rows[0].weekly_summary_id],
          );
          links.push({
            sendId: rows[0].id,
            clientId: rows[0].client_id,
            url: rows[0].wa_url,
          });
        }
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "weekly_summary.queue_send",
          entityType: "weekly_summary_sends",
          meta: { count: links.length },
        });
        return { links, message: "פתח את קישורי WhatsApp אחד אחרי השני (מצב טייס)." };
      });
    });

    scoped.get("/coach/clients/:id/weekly-summary/history", async (req) => {
      const { id } = req.params as { id: string };
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `SELECT ws.id, ws.period_start, ws.period_end, ws.send_status, ws.delivered_at,
                  ws.is_partial, ws.created_at, ws.image_key,
                  (SELECT json_agg(s ORDER BY s.created_at DESC)
                   FROM weekly_summary_sends s
                   WHERE s.weekly_summary_id=ws.id AND s.deleted_at IS NULL) AS sends
           FROM weekly_summaries ws
           WHERE ws.client_id=$1 AND ws.deleted_at IS NULL
           ORDER BY ws.period_start DESC LIMIT 26`,
          [id],
        );
        const out = [];
        for (const r of rows) {
          out.push({
            ...r,
            imageUrl: await summaryImageUrl(r.image_key),
          });
        }
        return { history: out };
      });
    });
  });

  // —— Admin settings extensions ——
  app.register(async (scoped) => {
    scoped.addHook("preHandler", requireAuth(["admin"]));

    scoped.patch("/admin/settings/v1", async (req) => {
      const body = z
        .object({
          cancelCutoffMinutes: z.number().int().min(0).max(24 * 60).optional(),
          minLoggedDays: z.number().int().min(1).max(7).optional(),
          stepsTarget: z.number().int().positive().optional(),
          summarySchedule: z.string().optional(),
          summaryPilotOnly: z.boolean().optional(),
          pushEnabled: z.boolean().optional(),
          prefs: z.record(z.boolean()).optional(),
          brandColors: z.record(z.string()).optional(),
          rotateIcsToken: z.boolean().optional(),
        })
        .parse(req.body);

      return withRls(req.auth!, async (c) => {
        let icsToken: string | undefined;
        if (body.rotateIcsToken) {
          icsToken = randomBytes(24).toString("hex");
        }
        const prefs = body.prefs
          ? Object.fromEntries(
              Object.entries(body.prefs).filter(([k]) =>
                (BUSINESS_PREF_KEYS as readonly string[]).includes(k),
              ),
            )
          : null;
        await c.query(
          `UPDATE gym_settings SET
             cancel_cutoff_minutes = COALESCE($1, cancel_cutoff_minutes),
             min_logged_days = COALESCE($2, min_logged_days),
             steps_target = COALESCE($3, steps_target),
             summary_schedule = COALESCE($4, summary_schedule),
             summary_pilot_only = COALESCE($5, summary_pilot_only),
             push_enabled = COALESCE($6, push_enabled),
             prefs = CASE WHEN $7::jsonb IS NULL THEN prefs ELSE prefs || $7::jsonb END,
             brand_colors = CASE WHEN $8::jsonb IS NULL THEN brand_colors ELSE brand_colors || $8::jsonb END,
             ics_token = COALESCE($9, ics_token)
           WHERE id=1`,
          [
            body.cancelCutoffMinutes ?? null,
            body.minLoggedDays ?? null,
            body.stepsTarget ?? null,
            body.summarySchedule ?? null,
            body.summaryPilotOnly ?? null,
            body.pushEnabled ?? null,
            prefs ? JSON.stringify(prefs) : null,
            body.brandColors ? JSON.stringify(body.brandColors) : null,
            icsToken ?? null,
          ],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "settings.update_v1",
          entityType: "gym_settings",
          meta: body as Record<string, unknown>,
        });
        const { rows } = await c.query(`SELECT * FROM gym_settings WHERE id=1`);
        const s = rows[0];
        const icsUrl = `${env.publicApiUrl || env.publicWebUrl}/public/calendar.ics?token=${s.ics_token}`;
        return {
          settings: s,
          icsUrl,
          googleCalendarLink: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(icsUrl)}`,
        };
      });
    });

    scoped.patch("/admin/plans/:id/payment-link", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ paymentLinkUrl: z.string().url().nullable() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows: before } = await c.query(`SELECT payment_link_url, price_ils FROM plans WHERE id=$1`, [
          id,
        ]);
        const { rows } = await c.query(
          `UPDATE plans SET payment_link_url=$2 WHERE id=$1 RETURNING *`,
          [id, body.paymentLinkUrl],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "plan.payment_link",
          entityType: "plan",
          entityId: id,
          meta: { before: before[0]?.payment_link_url, after: body.paymentLinkUrl },
        });
        return { plan: rows[0] };
      });
    });

    scoped.patch("/admin/products/:id/payment-link", async (req) => {
      const { id } = req.params as { id: string };
      const body = z.object({ paymentLinkUrl: z.string().url().nullable() }).parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE products SET payment_link_url=$2 WHERE id=$1 RETURNING *`,
          [id, body.paymentLinkUrl],
        );
        return { product: rows[0] };
      });
    });
  });

  // —— Client weekly summary + prefs ——
  app.register(async (scoped) => {
    scoped.addHook("preHandler", requireAuth(["client", "admin"]));

    scoped.get("/client/weekly-summary", async (req) => {
      const clientId = requireClientId(req);
      const q = z
        .object({
          periodStart: z.string().optional(),
          periodEnd: z.string().optional(),
        })
        .parse(req.query);
      const period = q.periodStart && q.periodEnd
        ? { start: q.periodStart, end: q.periodEnd }
        : defaultPeriod();
      const t0 = Date.now();
      return withRls(req.auth!, async (c) => {
        const computed = await computeClientSummary(c, clientId, period.start, period.end, {
          allowInactive: true,
        });
        if (!computed) {
          return {
            periodStart: period.start,
            periodEnd: period.end,
            empty: true,
            message: "אין סיכום לשבוע זה",
            elapsedMs: Date.now() - t0,
          };
        }
        const { rows: existing } = await c.query(
          `SELECT * FROM weekly_summaries
           WHERE client_id=$1 AND period_start=$2 AND period_end=$3 AND deleted_at IS NULL
           LIMIT 1`,
          [clientId, period.start, period.end],
        );
        let row = existing[0];
        if (!row) {
          const charts = await renderAllChartPngs(computed);
          const chartKeys = await storeSummaryCharts(clientId, period.start, charts);
          const cover = await renderSummaryPng(computed);
          const imageKey = await storeSummaryImage(clientId, period.start, cover);
          const { rows } = await c.query(
            `INSERT INTO weekly_summaries (
               client_id, period_start, period_end, computed, image_key, chart_images,
               send_text, channel, send_status, is_partial, logged_days
             ) VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7,'in_app','draft',$8,$9)
             RETURNING *`,
            [
              clientId,
              period.start,
              period.end,
              JSON.stringify(computed),
              imageKey,
              JSON.stringify(chartKeys),
              fillTemplate("שלום {{name}}, הסיכום השבועי שלך ({{dates}}).", computed, ""),
              computed.isPartial,
              computed.loggedDays,
            ],
          );
          row = rows[0];
        }
        return {
          elapsedMs: Date.now() - t0,
          periodStart: period.start,
          periodEnd: period.end,
          summary: await enhanceSummaryPayload(row, computed as never),
          charts: computed,
        };
      });
    });

    scoped.get("/client/weekly-summary/weeks", async (req) => {
      const clientId = requireClientId(req);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `SELECT period_start, period_end, is_partial, send_status
           FROM weekly_summaries
           WHERE client_id=$1 AND deleted_at IS NULL
           ORDER BY period_start DESC LIMIT 16`,
          [clientId],
        );
        const fallback = defaultPeriod();
        return { weeks: rows.length ? rows : [fallback], default: fallback };
      });
    });

    scoped.patch("/client/notification-prefs", async (req) => {
      const clientId = requireClientId(req);
      const body = z
        .object({
          meal_reminder: z.boolean().optional(),
          workout_reminder: z.boolean().optional(),
          class_reminder: z.boolean().optional(),
          waitlist_opened: z.boolean().optional(),
          membership_expiring: z.boolean().optional(),
          weekly_summary: z.boolean().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `UPDATE clients SET notification_prefs = notification_prefs || $2::jsonb
           WHERE id=$1 RETURNING notification_prefs, weekly_summary_enabled`,
          [clientId, JSON.stringify(body)],
        );
        if (body.weekly_summary !== undefined) {
          await c.query(`UPDATE clients SET weekly_summary_enabled=$2 WHERE id=$1`, [
            clientId,
            body.weekly_summary,
          ]);
        }
        return { prefs: rows[0]?.notification_prefs };
      });
    });

    scoped.get("/client/notification-prefs", async (req) => {
      const clientId = requireClientId(req);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `SELECT notification_prefs, weekly_summary_enabled FROM clients WHERE id=$1`,
          [clientId],
        );
        return {
          prefs: rows[0]?.notification_prefs,
          weeklySummaryEnabled: rows[0]?.weekly_summary_enabled,
        };
      });
    });

    scoped.get("/client/membership-card", async (req) => {
      const clientId = requireClientId(req);
      return withRls(req.auth!, async (c) => {
        const m = await getActiveMembership(c, clientId);
        if (!m) return { membership: null };
        const today = todayInJerusalem();
        let daysLeft: number | null = null;
        let badge = "פעיל";
        if (m.status === "frozen") badge = "מוקפא";
        else if (m.expired) badge = "פג";
        else if (m.ends_at) {
          const end = new Date(m.ends_at + "T12:00:00Z");
          const t = new Date(today + "T12:00:00Z");
          daysLeft = Math.ceil((end.getTime() - t.getTime()) / 86_400_000);
          if (daysLeft <= 14) badge = "עומד לפוג";
        }
        const { start } = weekBoundsFor(today);
        const { rows: weekUsed } = await c.query(
          `SELECT COUNT(*)::int AS n FROM bookings b
           JOIN classes cl ON cl.id = b.class_id
           WHERE b.client_id=$1 AND b.status IN ('confirmed','attended')
             AND b.deleted_at IS NULL
             AND cl.class_date >= $2::date AND cl.class_date <= ($2::date + 6)`,
          [clientId, start],
        );
        return {
          membership: {
            typeLabel: m.plan_kind === "punch" ? "כרטיסייה" : "מנוי תקופתי",
            planName: m.plan_name,
            status: m.status,
            badge,
            bigNumber:
              m.plan_kind === "punch"
                ? m.entries_left
                : `${weekUsed[0]?.n ?? 0}/${m.limit_per_week || "∞"}`,
            bigLabel:
              m.plan_kind === "punch" ? "כניסות נותרות" : "שיעורים השבוע",
            progress:
              m.plan_kind === "punch"
                ? null
                : m.limit_per_week
                  ? Math.min(1, (weekUsed[0]?.n ?? 0) / m.limit_per_week)
                  : 0,
            endsAt: m.ends_at,
            daysLeft,
            expired: m.expired,
            active: m.active,
          },
        };
      });
    });
  });
}

// silence unused ChartKind import warning in some TS configs
void (0 as unknown as ChartKind);
