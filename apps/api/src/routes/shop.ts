import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withRls, adminPool } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { requireCoachPerm } from "../plugins/coach-perms.js";
import { notifyCoach } from "../services/notifications.js";
import { writeAudit } from "../services/audit.js";
import { publicObjectUrl } from "../lib/s3.js";

function requireClientId(req: { auth?: { clientId: string | null } }) {
  if (!req.auth?.clientId) throw Object.assign(new Error("not a client"), { statusCode: 403 });
  return req.auth.clientId;
}

function mediaUrl(key: string | null) {
  return key ? publicObjectUrl(key) : null;
}

export async function shopRoutes(app: FastifyInstance) {
  app.get("/shop/catalog", { preHandler: requireAuth(["client", "coach", "admin"]) }, async (req) => {
    return withRls(req.auth!, async (c) => {
      const { rows: plans } = await c.query(
        `SELECT id, code, name, price_ils, kind, months, entries, valid_days,
                limit_per_day, limit_per_week, limit_per_month, limit_total, image_key, active,
                payment_link_url
         FROM plans WHERE active AND deleted_at IS NULL ORDER BY price_ils`,
      );
      const { rows: products } = await c.query(
        `SELECT id, code, name, description, price_ils, stock, image_key, active,
                payment_link_url
         FROM products WHERE active AND deleted_at IS NULL ORDER BY name`,
      );
      return {
        plans: plans.map((p) => ({
          ...p,
          imageUrl: mediaUrl(p.image_key),
          paymentLinkUrl: p.payment_link_url ?? null,
        })),
        products: products.map((p) => ({
          ...p,
          imageUrl: mediaUrl(p.image_key),
          paymentLinkUrl: p.payment_link_url ?? null,
        })),
      };
    });
  });

  app.get(
    "/client/orders",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req) => {
      const clientId = requireClientId(req);
      return withRls(req.auth!, async (c) => {
        const { rows: orders } = await c.query(
          `SELECT * FROM orders WHERE client_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC`,
          [clientId],
        );
        const out = [];
        for (const o of orders) {
          const { rows: items } = await c.query(
            `SELECT * FROM order_items WHERE order_id=$1`,
            [o.id],
          );
          out.push({ ...o, items });
        }
        return { orders: out };
      });
    },
  );

  app.post(
    "/client/orders",
    { preHandler: requireAuth(["client", "admin"]) },
    async (req, reply) => {
      const clientId = requireClientId(req);
      const body = z
        .object({
          planId: z.string().uuid().optional(),
          productId: z.string().uuid().optional(),
          qty: z.number().int().min(1).default(1),
          notes: z.string().optional(),
        })
        .refine((b) => !!b.planId || !!b.productId, { message: "planId or productId required" })
        .parse(req.body);

      return withRls(req.auth!, async (c) => {
        let name = "";
        let unitPrice = 0;
        let planId: string | null = body.planId ?? null;
        let productId: string | null = body.productId ?? null;

        if (body.planId) {
          const { rows } = await c.query(`SELECT * FROM plans WHERE id=$1 AND active`, [body.planId]);
          if (!rows.length) {
            reply.code(404);
            return { error: "plan_not_found" };
          }
          name = rows[0].name;
          unitPrice = Number(rows[0].price_ils);
        } else if (body.productId) {
          const { rows } = await c.query(`SELECT * FROM products WHERE id=$1 AND active`, [
            body.productId,
          ]);
          if (!rows.length) {
            reply.code(404);
            return { error: "product_not_found" };
          }
          if (Number(rows[0].stock) < body.qty) {
            reply.code(409);
            return { error: "out_of_stock", message: "אין מספיק מלאי" };
          }
          name = rows[0].name;
          unitPrice = Number(rows[0].price_ils);
        }

        const amount = unitPrice * body.qty;
        const { rows: orows } = await c.query(
          `INSERT INTO orders (client_id, amount_ils, status, notes)
           VALUES ($1,$2,'recorded',$3) RETURNING *`,
          [clientId, amount, body.notes ?? "MVP — ללא תשלום אמיתי"],
        );
        const order = orows[0];
        await c.query(
          `INSERT INTO order_items (order_id, product_id, plan_id, name, qty, unit_price_ils)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [order.id, productId, planId, name, body.qty, unitPrice],
        );

        // If plan purchased: create/extend membership (no payment — recorded only)
        if (planId) {
          const { rows: plans } = await c.query(`SELECT * FROM plans WHERE id=$1`, [planId]);
          const p = plans[0];
          const starts = new Date();
          let ends: string | null = null;
          if (p.kind === "period" && p.months) {
            const e = new Date(starts);
            e.setMonth(e.getMonth() + Number(p.months));
            ends = e.toISOString().slice(0, 10);
          } else if (p.valid_days) {
            const e = new Date(starts);
            e.setDate(e.getDate() + Number(p.valid_days));
            ends = e.toISOString().slice(0, 10);
          }
          await c.query(
            `UPDATE memberships SET status='expired' WHERE client_id=$1 AND status='active'`,
            [clientId],
          );
          await c.query(
            `INSERT INTO memberships (client_id, plan_id, starts_at, ends_at, entries_left, status)
             VALUES ($1,$2,CURRENT_DATE,$3,$4,'active')`,
            [clientId, planId, ends, p.kind === "punch" ? p.entries : null],
          );
          // Reactivate user if inactive due to expiry
          await c.query(
            `UPDATE users SET status='active'
             WHERE id=(SELECT user_id FROM clients WHERE id=$1) AND status='inactive'`,
            [clientId],
          );
        }

        if (productId) {
          await c.query(`UPDATE products SET stock = GREATEST(stock - $2, 0) WHERE id=$1`, [
            productId,
            body.qty,
          ]);
        }

        const { rows: u } = await c.query(
          `SELECT u.name FROM clients cl JOIN users u ON u.id=cl.user_id WHERE cl.id=$1`,
          [clientId],
        );
        await notifyCoach(c, {
          clientId,
          type: "buy",
          body: `${u[0]?.name ?? "לקוח"} הזמין/ה ${name} · ₪${amount} (נרשם ללא חיוב)`,
          linkEntityType: "order",
          linkEntityId: order.id,
        });
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "order.create",
          entityType: "order",
          entityId: order.id,
          meta: { planId, productId, amount },
        });
        return { order, message: "ההזמנה נרשמה והועברה למאמן. אין חיוב באפליקציה." };
      });
    },
  );

  // Admin / coach shop management
  app.post(
    "/coach/products",
    { preHandler: [requireAuth(["coach", "admin"]), requireCoachPerm("can_manage_shop")] },
    async (req) => {
      const body = z
        .object({
          code: z.string().optional(),
          name: z.string().min(1),
          description: z.string().optional(),
          priceIls: z.number().nonnegative(),
          stock: z.number().int().nonnegative().default(0),
          imageKey: z.string().optional(),
        })
        .parse(req.body);
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO products (code, name, description, price_ils, stock, image_key, active)
           VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING *`,
          [
            body.code ?? null,
            body.name,
            body.description ?? "",
            body.priceIls,
            body.stock,
            body.imageKey ?? null,
          ],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "product.create",
          entityType: "product",
          entityId: rows[0].id,
        });
        return { product: { ...rows[0], imageUrl: mediaUrl(rows[0].image_key) } };
      });
    },
  );

  app.post(
    "/coach/plans",
    { preHandler: [requireAuth(["admin", "coach"]), requireCoachPerm("can_manage_memberships")] },
    async (req) => {
      const body = z
        .object({
          code: z.string().optional(),
          name: z.string().min(1),
          priceIls: z.number().nonnegative(),
          kind: z.enum(["period", "punch"]),
          months: z.number().int().optional(),
          entries: z.number().int().optional(),
          validDays: z.number().int().optional(),
          limitPerDay: z.number().int().default(1),
          limitPerWeek: z.number().int().default(0),
          limitPerMonth: z.number().int().default(0),
          limitTotal: z.number().int().optional(),
          imageKey: z.string().optional(),
        })
        .parse(req.body);
      // plans_write is admin-only under RLS — use admin pool for coach with permission in phase2 admin check later
      const pool = req.auth!.role === "admin" ? null : adminPool;
      if (pool) {
        const { rows } = await pool.query(
          `INSERT INTO plans (code, name, price_ils, kind, months, entries, valid_days,
            limit_per_day, limit_per_week, limit_per_month, limit_total, image_key, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true) RETURNING *`,
          [
            body.code ?? null,
            body.name,
            body.priceIls,
            body.kind,
            body.months ?? null,
            body.entries ?? null,
            body.validDays ?? null,
            body.limitPerDay,
            body.limitPerWeek,
            body.limitPerMonth,
            body.limitTotal ?? null,
            body.imageKey ?? null,
          ],
        );
        await writeAudit(pool, {
          actorUserId: req.auth!.userId,
          action: "plan.create",
          entityType: "plan",
          entityId: rows[0].id,
        });
        return { plan: rows[0] };
      }
      return withRls(req.auth!, async (c) => {
        const { rows } = await c.query(
          `INSERT INTO plans (code, name, price_ils, kind, months, entries, valid_days,
            limit_per_day, limit_per_week, limit_per_month, limit_total, image_key, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true) RETURNING *`,
          [
            body.code ?? null,
            body.name,
            body.priceIls,
            body.kind,
            body.months ?? null,
            body.entries ?? null,
            body.validDays ?? null,
            body.limitPerDay,
            body.limitPerWeek,
            body.limitPerMonth,
            body.limitTotal ?? null,
            body.imageKey ?? null,
          ],
        );
        await writeAudit(c, {
          actorUserId: req.auth!.userId,
          action: "plan.create",
          entityType: "plan",
          entityId: rows[0].id,
        });
        return { plan: rows[0] };
      });
    },
  );
}
