import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HEALTH_DECLARATION_TEXT } from "@avivfit/shared";
import { adminPool } from "../db/pool.js";
import { env } from "../config.js";
import { generateOtpCode, generateToken, hashToken } from "../lib/crypto.js";
import { sendOtpEmail } from "../lib/mail.js";
import { requireAuth } from "../plugins/auth.js";

export async function authRoutes(app: FastifyInstance) {
  app.post("/auth/request-otp", async (req, reply) => {
    const body = z.object({ email: z.string().email() }).parse(req.body);
    const email = body.email.toLowerCase();
    const { rows } = await adminPool.query(
      `SELECT id, status FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email],
    );
    if (!rows.length) {
      // Do not reveal whether the email exists
      return { ok: true };
    }
    if (rows[0].status === "invited") {
      return reply.code(403).send({
        error: "יש להשלים הזמנה והצהרת בריאות לפני התחברות",
        code: "onboarding_required",
      });
    }
    const code = generateOtpCode();
    const codeHash = hashToken(code);
    await adminPool.query(
      `INSERT INTO auth_otps (email, code_hash, expires_at)
       VALUES ($1,$2, now() + ($3 || ' minutes')::interval)`,
      [email, codeHash, String(env.otpTtlMinutes)],
    );
    try {
      await sendOtpEmail(email, code);
    } catch (e) {
      // Local/CI without Mailpit: still return ok + devCode so login works
      app.log.warn({ err: e }, "otp email send failed");
      if (env.isProd) throw e;
    }
    return {
      ok: true,
      ...(env.nodeEnv !== "production" ? { devCode: code } : {}),
    };
  });

  app.post("/auth/verify-otp", async (req, reply) => {
    const body = z
      .object({ email: z.string().email(), code: z.string().min(4).max(8) })
      .parse(req.body);
    const email = body.email.toLowerCase();
    const { rows } = await adminPool.query(
      `SELECT id, code_hash, attempts, expires_at, consumed_at
       FROM auth_otps
       WHERE email = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [email],
    );
    const otp = rows[0];
    if (!otp || otp.consumed_at || new Date(otp.expires_at) < new Date()) {
      return reply.code(401).send({ error: "קוד לא תקין או שפג תוקף", code: "invalid_otp" });
    }
    if (otp.attempts >= 5) {
      return reply.code(429).send({ error: "יותר מדי ניסיונות", code: "otp_locked" });
    }
    await adminPool.query(`UPDATE auth_otps SET attempts = attempts + 1 WHERE id = $1`, [otp.id]);
    if (hashToken(body.code) !== otp.code_hash) {
      return reply.code(401).send({ error: "קוד לא תקין", code: "invalid_otp" });
    }
    await adminPool.query(`UPDATE auth_otps SET consumed_at = now() WHERE id = $1`, [otp.id]);

    const userRes = await adminPool.query(
      `SELECT u.id, u.name, u.email, u.role, u.status, c.id AS client_id
       FROM users u
       LEFT JOIN clients c ON c.user_id = u.id AND c.deleted_at IS NULL
       WHERE u.email = $1 AND u.deleted_at IS NULL`,
      [email],
    );
    const user = userRes.rows[0];
    if (!user || user.status === "deleted" || user.status === "invited") {
      return reply.code(403).send({ error: "המשתמש אינו פעיל", code: "inactive" });
    }

    const token = generateToken();
    await adminPool.query(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
       VALUES ($1,$2, now() + interval '30 days')`,
      [user.id, hashToken(token)],
    );

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        clientId: user.client_id,
      },
    };
  });

  app.get("/auth/me", { preHandler: requireAuth() }, async (req) => {
    const a = req.auth!;
    let onboarding = null as null | { healthDone: boolean; invitePending: boolean };
    if (a.role === "client" && a.clientId) {
      const hd = await adminPool.query(
        `SELECT 1 FROM health_declarations WHERE client_id = $1 AND deleted_at IS NULL LIMIT 1`,
        [a.clientId],
      );
      onboarding = { healthDone: !!hd.rowCount, invitePending: false };
    }
    return {
      user: {
        id: a.userId,
        name: a.name,
        email: a.email,
        role: a.role,
        clientId: a.clientId,
      },
      onboarding,
      healthDeclarationText: HEALTH_DECLARATION_TEXT,
      healthDeclarationVersion: env.healthDeclarationVersion,
    };
  });

  app.post("/auth/logout", { preHandler: requireAuth() }, async (req) => {
    const header = req.headers.authorization!;
    const token = header.slice("Bearer ".length).trim();
    await adminPool.query(
      `UPDATE auth_sessions SET revoked_at = now() WHERE token_hash = $1`,
      [hashToken(token)],
    );
    return { ok: true };
  });
}
