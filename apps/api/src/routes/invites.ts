import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HEALTH_DECLARATION_TEXT } from "@avivfit/shared";
import { adminPool } from "../db/pool.js";
import { env } from "../config.js";
import { generateInviteCode, generateToken, hashToken } from "../lib/crypto.js";
import { sendInviteEmail } from "../lib/mail.js";
import { requireAuth } from "../plugins/auth.js";
import { writeAudit } from "../services/audit.js";
import { requireCoachPerm } from "../plugins/coach-perms.js";

export async function inviteRoutes(app: FastifyInstance) {
  app.post(
    "/coach/clients",
    { preHandler: [requireAuth(["coach", "admin"]), requireCoachPerm("can_invite_clients")] },
    async (req, reply) => {
      const body = z
        .object({
          name: z.string().min(2),
          email: z.string().email(),
          phone: z.string().optional(),
          clientType: z.enum(["gym", "online"]).default("gym"),
          sendEmail: z.boolean().default(true),
        })
        .parse(req.body);

      const email = body.email.toLowerCase();
      const exists = await adminPool.query(`SELECT 1 FROM users WHERE email = $1`, [email]);
      if (exists.rowCount) {
        return reply.code(409).send({ error: "אימייל כבר קיים במערכת", code: "email_exists" });
      }

      const coachId = req.auth!.userId;
      const db = await adminPool.connect();
      try {
        await db.query("BEGIN");
        const u = await db.query(
          `INSERT INTO users (name, phone, email, role, status)
           VALUES ($1,$2,$3,'client','invited') RETURNING id`,
          [body.name, body.phone ?? null, email],
        );
        const c = await db.query(
          `INSERT INTO clients (user_id, coach_id, client_type, target_kcal, target_protein, target_carbs, target_fat)
           VALUES ($1,$2,$3,2000,140,200,60) RETURNING id`,
          [u.rows[0].id, coachId, body.clientType],
        );
        const code = generateInviteCode();
        const token = generateToken();
        await db.query(
          `INSERT INTO invites (client_id, code, token, expires_at, status, invited_by)
           VALUES ($1,$2,$3, now() + ($4 || ' days')::interval, 'sent', $5)`,
          [c.rows[0].id, code, token, String(env.inviteTtlDays), req.auth!.userId],
        );
        await db.query("COMMIT");
        const link = `${env.publicWebUrl}/#/invite/${token}`;
        if (body.sendEmail) {
          await sendInviteEmail(email, body.name, link, code);
        }
        await writeAudit(adminPool, {
          actorUserId: req.auth!.userId,
          action: "invite.create",
          entityType: "client",
          entityId: c.rows[0].id,
          meta: { email, code },
        });
        return { clientId: c.rows[0].id as string, code, token, link };
      } catch (e) {
        try {
          await db.query("ROLLBACK");
        } catch {
          /* ignore */
        }
        throw e;
      } finally {
        db.release();
      }
    },
  );

  app.get("/invites/:token", async (req, reply) => {
    const { token } = req.params as { token: string };
    const { rows } = await adminPool.query(
      `SELECT i.id, i.status, i.expires_at, i.code, u.name, u.email, c.id AS client_id, c.client_type
       FROM invites i
       JOIN clients c ON c.id = i.client_id
       JOIN users u ON u.id = c.user_id
       WHERE i.token = $1 AND i.deleted_at IS NULL`,
      [token],
    );
    const inv = rows[0];
    if (!inv) return reply.code(404).send({ error: "הזמנה לא נמצאה", code: "not_found" });
    if (inv.status === "accepted") {
      return reply.code(409).send({ error: "ההזמנה כבר מומשה", code: "accepted" });
    }
    if (new Date(inv.expires_at) < new Date()) {
      await adminPool.query(`UPDATE invites SET status='expired' WHERE id=$1`, [inv.id]);
      return reply.code(410).send({ error: "ההזמנה פגה", code: "expired" });
    }
    if (inv.status === "sent") {
      await adminPool.query(`UPDATE invites SET status='opened' WHERE id=$1`, [inv.id]);
    }
    return {
      name: inv.name,
      email: inv.email,
      clientType: inv.client_type,
      code: inv.code,
      healthDeclarationText: HEALTH_DECLARATION_TEXT,
      healthDeclarationVersion: env.healthDeclarationVersion,
      onlineRequirements:
        inv.client_type === "online"
          ? ["משקל מטבח", "משקל גוף", "סרט מדידה", "הצהרת בריאות חתומה"]
          : [],
    };
  });

  app.post("/invites/:token/complete", {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "1 minute",
        keyGenerator: (req) => `${req.ip}:${(req.params as { token?: string }).token ?? ""}`,
      },
    },
  }, async (req, reply) => {
    const { token } = req.params as { token: string };
    const body = z
      .object({
        phone: z.string().optional(),
        age: z.number().int().min(10).max(100).optional(),
        heightCm: z.number().min(100).max(250).optional(),
        answers: z.record(z.any()).default({}),
        signatureData: z.string().min(8),
        consentMedical: z.literal(true),
        consentTerms: z.literal(true),
      })
      .parse(req.body);

    const { rows } = await adminPool.query(
      `SELECT i.id AS invite_id, i.status, i.expires_at, c.id AS client_id, u.id AS user_id, u.email, u.name
       FROM invites i
       JOIN clients c ON c.id = i.client_id
       JOIN users u ON u.id = c.user_id
       WHERE i.token = $1`,
      [token],
    );
    const inv = rows[0];
    if (!inv) return reply.code(404).send({ error: "הזמנה לא נמצאה", code: "not_found" });
    if (inv.status === "accepted") {
      return reply.code(409).send({ error: "ההזמנה כבר מומשה", code: "accepted" });
    }
    if (new Date(inv.expires_at) < new Date()) {
      return reply.code(410).send({ error: "ההזמנה פגה", code: "expired" });
    }

    await adminPool.query("BEGIN");
    try {
      await adminPool.query(
        `UPDATE users SET phone = COALESCE($2, phone), status = 'active' WHERE id = $1`,
        [inv.user_id, body.phone ?? null],
      );
      await adminPool.query(
        `UPDATE clients SET age=$2, height_cm=$3, onboarding_completed_at=now() WHERE id=$1`,
        [inv.client_id, body.age ?? null, body.heightCm ?? null],
      );
      await adminPool.query(
        `INSERT INTO health_declarations (
          client_id, answers, signed_at, text_version, declaration_text, signature_data,
          consent_medical, consent_terms
        ) VALUES ($1,$2::jsonb, now(), $3, $4, $5, true, true)`,
        [
          inv.client_id,
          JSON.stringify(body.answers),
          env.healthDeclarationVersion,
          HEALTH_DECLARATION_TEXT,
          body.signatureData,
        ],
      );
      await adminPool.query(`UPDATE invites SET status='accepted' WHERE id=$1`, [inv.invite_id]);
      await adminPool.query("COMMIT");
    } catch (e) {
      await adminPool.query("ROLLBACK");
      throw e;
    }

    const sessionToken = generateToken();
    await adminPool.query(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
       VALUES ($1,$2, now() + interval '30 days')`,
      [inv.user_id, hashToken(sessionToken)],
    );

    return {
      token: sessionToken,
      user: {
        id: inv.user_id,
        name: inv.name,
        email: inv.email,
        role: "client",
        clientId: inv.client_id,
      },
    };
  });

  app.post("/invites/redeem-code", async (req, reply) => {
    const body = z.object({ code: z.string().min(4) }).parse(req.body);
    const { rows } = await adminPool.query(
      `SELECT token FROM invites WHERE upper(code)=upper($1) AND deleted_at IS NULL`,
      [body.code],
    );
    if (!rows.length) return reply.code(404).send({ error: "קוד לא נמצא", code: "not_found" });
    return { token: rows[0].token as string };
  });
}
