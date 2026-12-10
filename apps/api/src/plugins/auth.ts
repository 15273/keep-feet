import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { adminPool } from "../db/pool.js";
import { hashToken } from "../lib/crypto.js";
import { env } from "../config.js";
import type { AuthContext } from "../types.js";
import type { Role } from "@avivfit/shared";

export async function resolveAuth(token: string): Promise<AuthContext | null> {
  const tokenHash = hashToken(token);
  const { rows } = await adminPool.query(
    `SELECT u.id, u.role, u.email, u.name, u.status, c.id AS client_id
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN clients c ON c.user_id = u.id AND c.deleted_at IS NULL
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > now()
       AND u.deleted_at IS NULL`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row || row.status === "deleted") return null;
  return {
    userId: row.id,
    role: row.role as Role,
    email: row.email,
    name: row.name,
    clientId: row.client_id,
  };
}

function extractToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const t = header.slice("Bearer ".length).trim();
    if (t) return t;
  }
  const cookieToken = (req.cookies as Record<string, string | undefined> | undefined)?.[
    env.cookieName
  ];
  if (cookieToken) return cookieToken;
  return null;
}

export async function authPlugin(app: FastifyInstance) {
  app.decorateRequest("auth", undefined);

  app.addHook("preHandler", async (req) => {
    const token = extractToken(req);
    if (!token) return;
    req.auth = (await resolveAuth(token)) ?? undefined;
  });
}

export function requireAuth(roles?: Role[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.auth) {
      return reply.code(401).send({ error: "נדרשת התחברות", code: "unauthorized" });
    }
    if (roles && !roles.includes(req.auth.role)) {
      return reply.code(403).send({ error: "אין הרשאה", code: "forbidden" });
    }
  };
}
