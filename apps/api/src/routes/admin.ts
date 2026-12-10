import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { withRls, adminPool } from "../db/pool.js";
import { requireAuth } from "../plugins/auth.js";
import { writeAudit } from "../services/audit.js";
import { putPublicObject, publicObjectUrl } from "../lib/s3.js";

const DEFAULT_PERMS = {
  can_edit_library: true,
  can_edit_menus: true,
  can_edit_programs: true,
  can_manage_classes: true,
  can_manage_memberships: true,
  can_send_summaries: true,
  can_invite_clients: true,
  can_view_finance: false,
  can_manage_shop: false,
};

export async function adminRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth(["admin", "coach"]));

  app.get("/admin/settings", async (req) => {
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(`SELECT * FROM gym_settings WHERE id=1`);
      const s = rows[0] || {};
      return {
        settings: {
          ...s,
          logoUrl: s.logo_key ? publicObjectUrl(s.logo_key) : null,
          splashUrl: s.splash_key ? publicObjectUrl(s.splash_key) : null,
          galleryUrls: Array.isArray(s.gallery_keys)
            ? s.gallery_keys.map((k: string) => publicObjectUrl(k))
            : [],
        },
      };
    });
  });

  app.patch("/admin/settings", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    const body = z
      .object({
        cancelCutoffMinutes: z.number().int().min(0).max(24 * 60).optional(),
        summaryTemplate: z.string().min(10).optional(),
        brandName: z.string().optional(),
        brandSubline: z.string().optional(),
        logoKey: z.string().nullable().optional(),
        splashKey: z.string().nullable().optional(),
        galleryKeys: z.array(z.string()).optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      await c.query(
        `UPDATE gym_settings SET
           cancel_cutoff_minutes = COALESCE($2, cancel_cutoff_minutes),
           summary_template = COALESCE($3, summary_template),
           brand_name = COALESCE($4, brand_name),
           brand_subline = COALESCE($5, brand_subline),
           gallery_keys = COALESCE($6::jsonb, gallery_keys)
         WHERE id=1`,
        [
          1,
          body.cancelCutoffMinutes ?? null,
          body.summaryTemplate ?? null,
          body.brandName ?? null,
          body.brandSubline ?? null,
          body.galleryKeys ? JSON.stringify(body.galleryKeys) : null,
        ],
      );
      if (body.logoKey !== undefined) {
        await c.query(`UPDATE gym_settings SET logo_key=$1 WHERE id=1`, [body.logoKey]);
      }
      if (body.splashKey !== undefined) {
        await c.query(`UPDATE gym_settings SET splash_key=$1 WHERE id=1`, [body.splashKey]);
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "settings.update",
        entityType: "gym_settings",
        entityId: undefined,
        meta: body as Record<string, unknown>,
      });
      const { rows } = await c.query(`SELECT * FROM gym_settings WHERE id=1`);
      return { settings: rows[0] };
    });
  });

  app.post("/admin/branding/upload", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    const mp = await req.file();
    if (!mp) return reply.code(400).send({ error: "file_required" });
    const kind = (mp.fields as Record<string, { value?: string }>)?.kind?.value ?? "gallery";
    const buf = await mp.toBuffer();
    const ext = (mp.filename.split(".").pop() || "png").toLowerCase();
    const key = `branding/${kind}-${randomUUID()}.${ext}`;
    await putPublicObject(key, buf, mp.mimetype || "image/png");

    return withRls(req.auth!, async (c) => {
      if (kind === "logo") {
        await c.query(`UPDATE gym_settings SET logo_key=$1 WHERE id=1`, [key]);
      } else if (kind === "splash") {
        await c.query(`UPDATE gym_settings SET splash_key=$1 WHERE id=1`, [key]);
      } else {
        await c.query(
          `UPDATE gym_settings SET gallery_keys = gallery_keys || $1::jsonb WHERE id=1`,
          [JSON.stringify([key])],
        );
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "branding.upload",
        entityType: "gym_settings",
        meta: { kind, key },
      });
      return { key, url: publicObjectUrl(key) };
    });
  });

  app.get("/admin/coaches", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `SELECT u.id, u.name, u.email, u.phone, u.status, cp.*
         FROM users u
         LEFT JOIN coach_permissions cp ON cp.coach_user_id = u.id
         WHERE u.role IN ('coach','admin') AND u.deleted_at IS NULL
         ORDER BY u.name`,
      );
      return { coaches: rows };
    });
  });

  app.put("/admin/coaches/:id/permissions", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    const { id } = req.params as { id: string };
    const body = z
      .object({
        canEditLibrary: z.boolean().optional(),
        canEditMenus: z.boolean().optional(),
        canEditPrograms: z.boolean().optional(),
        canManageClasses: z.boolean().optional(),
        canManageMemberships: z.boolean().optional(),
        canSendSummaries: z.boolean().optional(),
        canInviteClients: z.boolean().optional(),
        canViewFinance: z.boolean().optional(),
        canManageShop: z.boolean().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      await c.query(
        `INSERT INTO coach_permissions (
           coach_user_id, can_edit_library, can_edit_menus, can_edit_programs,
           can_manage_classes, can_manage_memberships, can_send_summaries,
           can_invite_clients, can_view_finance, can_manage_shop
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (coach_user_id) DO UPDATE SET
           can_edit_library = EXCLUDED.can_edit_library,
           can_edit_menus = EXCLUDED.can_edit_menus,
           can_edit_programs = EXCLUDED.can_edit_programs,
           can_manage_classes = EXCLUDED.can_manage_classes,
           can_manage_memberships = EXCLUDED.can_manage_memberships,
           can_send_summaries = EXCLUDED.can_send_summaries,
           can_invite_clients = EXCLUDED.can_invite_clients,
           can_view_finance = EXCLUDED.can_view_finance,
           can_manage_shop = EXCLUDED.can_manage_shop,
           updated_at = now()`,
        [
          id,
          body.canEditLibrary ?? DEFAULT_PERMS.can_edit_library,
          body.canEditMenus ?? DEFAULT_PERMS.can_edit_menus,
          body.canEditPrograms ?? DEFAULT_PERMS.can_edit_programs,
          body.canManageClasses ?? DEFAULT_PERMS.can_manage_classes,
          body.canManageMemberships ?? DEFAULT_PERMS.can_manage_memberships,
          body.canSendSummaries ?? DEFAULT_PERMS.can_send_summaries,
          body.canInviteClients ?? DEFAULT_PERMS.can_invite_clients,
          body.canViewFinance ?? DEFAULT_PERMS.can_view_finance,
          body.canManageShop ?? DEFAULT_PERMS.can_manage_shop,
        ],
      );
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "coach.permissions",
        entityType: "user",
        entityId: id,
        meta: body as Record<string, unknown>,
      });
      return { ok: true };
    });
  });

  app.post("/admin/clients/:id/status", async (req, reply) => {
    if (req.auth!.role !== "admin" && req.auth!.role !== "coach") {
      reply.code(403);
      return { error: "forbidden" };
    }
    const { id } = req.params as { id: string };
    const body = z
      .object({
        status: z.enum(["active", "inactive"]),
        frozen: z.boolean().optional(),
      })
      .parse(req.body);

    return withRls(req.auth!, async (c) => {
      await c.query(
        `UPDATE users SET status=$2
         WHERE id=(SELECT user_id FROM clients WHERE id=$1)`,
        [id, body.status],
      );
      if (body.frozen !== undefined) {
        await c.query(`UPDATE clients SET frozen=$2 WHERE id=$1`, [id, body.frozen]);
      }
      if (body.status === "inactive") {
        await c.query(
          `UPDATE memberships SET status='expired'
           WHERE client_id=$1 AND status='active'`,
          [id],
        );
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "client.status",
        entityType: "client",
        entityId: id,
        meta: body,
      });
      return { ok: true };
    });
  });

  app.post("/admin/clients/:id/transfer", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    const { id } = req.params as { id: string };
    const body = z.object({ coachUserId: z.string().uuid() }).parse(req.body);
    return withRls(req.auth!, async (c) => {
      const { rows } = await c.query(
        `UPDATE clients SET coach_id=$2 WHERE id=$1 RETURNING id, coach_id`,
        [id, body.coachUserId],
      );
      if (!rows.length) {
        reply.code(404);
        return { error: "not_found" };
      }
      await writeAudit(c, {
        actorUserId: req.auth!.userId,
        action: "client.transfer",
        entityType: "client",
        entityId: id,
        meta: { coachUserId: body.coachUserId },
      });
      return { client: rows[0] };
    });
  });

  app.get("/admin/clients/export.csv", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    // Use admin pool so export includes all clients
    const { rows } = await adminPool.query(
      `SELECT u.name, u.email, u.phone, u.status, cl.client_type, cl.target_kcal,
              cl.age, cl.height_cm, m.status AS membership_status, m.ends_at, p.name AS plan_name,
              coach.name AS coach_name
       FROM clients cl
       JOIN users u ON u.id = cl.user_id
       LEFT JOIN users coach ON coach.id = cl.coach_id
       LEFT JOIN LATERAL (
         SELECT * FROM memberships WHERE client_id=cl.id AND deleted_at IS NULL
         ORDER BY created_at DESC LIMIT 1
       ) m ON true
       LEFT JOIN plans p ON p.id = m.plan_id
       WHERE cl.deleted_at IS NULL
       ORDER BY u.name`,
    );
    const header = [
      "name",
      "email",
      "phone",
      "status",
      "client_type",
      "target_kcal",
      "age",
      "height_cm",
      "membership_status",
      "ends_at",
      "plan_name",
      "coach_name",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [header.join(",")].concat(
      rows.map((r) => header.map((h) => esc(r[h as keyof typeof r])).join(",")),
    );
    await adminPool.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, meta)
       VALUES ($1,'client.export','clients',$2::jsonb)`,
      [req.auth!.userId, JSON.stringify({ count: rows.length })],
    );
    reply.header("content-type", "text/csv; charset=utf-8");
    reply.header("content-disposition", 'attachment; filename="avivfit-clients.csv"');
    return lines.join("\n");
  });

  app.delete("/admin/clients/:id", async (req, reply) => {
    if (req.auth!.role !== "admin") {
      reply.code(403);
      return { error: "admin_only" };
    }
    const { id } = req.params as { id: string };
    const db = await adminPool.connect();
    try {
      await db.query("BEGIN");
      const { rows } = await db.query(
        `SELECT user_id FROM clients WHERE id=$1 AND deleted_at IS NULL`,
        [id],
      );
      if (!rows.length) {
        await db.query("ROLLBACK");
        reply.code(404);
        return { error: "not_found" };
      }
      const userId = rows[0].user_id;
      // Soft-delete client data + user
      await db.query(`UPDATE clients SET deleted_at=now(), frozen=true WHERE id=$1`, [id]);
      await db.query(
        `UPDATE users SET deleted_at=now(), status='deleted', email = email || '.deleted.' || id::text WHERE id=$1`,
        [userId],
      );
      await db.query(
        `UPDATE food_logs SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
        [id],
      );
      await db.query(
        `UPDATE measurements SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
        [id],
      );
      await db.query(
        `UPDATE progress_photos SET deleted_at=now() WHERE client_id=$1 AND deleted_at IS NULL`,
        [id],
      );
      await db.query(
        `UPDATE memberships SET deleted_at=now(), status='cancelled' WHERE client_id=$1`,
        [id],
      );
      await db.query(
        `UPDATE bookings SET deleted_at=now(), status='cancelled' WHERE client_id=$1 AND status IN ('confirmed','waitlist')`,
        [id],
      );
      await db.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, meta)
         VALUES ($1,'client.delete','client',$2,$3::jsonb)`,
        [req.auth!.userId, id, JSON.stringify({ userId })],
      );
      await db.query("COMMIT");
      return { ok: true };
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    } finally {
      db.release();
    }
  });

  app.get("/coach/permissions/me", async (req) => {
    return withRls(req.auth!, async (c) => {
      if (req.auth!.role === "admin") {
        return { permissions: { ...DEFAULT_PERMS, can_view_finance: true, can_manage_shop: true } };
      }
      const { rows } = await c.query(
        `SELECT * FROM coach_permissions WHERE coach_user_id=$1`,
        [req.auth!.userId],
      );
      return { permissions: rows[0] ?? DEFAULT_PERMS };
    });
  });
}
