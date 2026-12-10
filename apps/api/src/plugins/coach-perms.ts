import type { FastifyReply, FastifyRequest } from "fastify";
import { adminPool } from "../db/pool.js";

export type CoachPermFlag =
  | "can_edit_library"
  | "can_edit_menus"
  | "can_edit_programs"
  | "can_manage_classes"
  | "can_manage_memberships"
  | "can_send_summaries"
  | "can_invite_clients"
  | "can_view_finance"
  | "can_manage_shop";

const DEFAULT_PERMS: Record<CoachPermFlag, boolean> = {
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

export async function loadCoachPerms(userId: string, role: string) {
  if (role === "admin") {
    return {
      ...DEFAULT_PERMS,
      can_view_finance: true,
      can_manage_shop: true,
    } as Record<CoachPermFlag, boolean>;
  }
  const { rows } = await adminPool.query(
    `SELECT * FROM coach_permissions WHERE coach_user_id=$1`,
    [userId],
  );
  if (!rows[0]) return { ...DEFAULT_PERMS };
  const r = rows[0];
  return {
    can_edit_library: !!r.can_edit_library,
    can_edit_menus: !!r.can_edit_menus,
    can_edit_programs: !!r.can_edit_programs,
    can_manage_classes: !!r.can_manage_classes,
    can_manage_memberships: !!r.can_manage_memberships,
    can_send_summaries: !!r.can_send_summaries,
    can_invite_clients: !!r.can_invite_clients,
    can_view_finance: !!r.can_view_finance,
    can_manage_shop: !!r.can_manage_shop,
  } as Record<CoachPermFlag, boolean>;
}

/** Enforce coach_permissions flags on mutating coach routes (M27). Admins always pass. */
export function requireCoachPerm(flag: CoachPermFlag) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.auth) {
      return reply.code(401).send({ error: "נדרשת התחברות", code: "unauthorized" });
    }
    if (req.auth.role === "admin") return;
    if (req.auth.role !== "coach") {
      return reply.code(403).send({ error: "אין הרשאה", code: "forbidden" });
    }
    const perms = await loadCoachPerms(req.auth.userId, req.auth.role);
    if (!perms[flag]) {
      return reply.code(403).send({
        error: "אין הרשאת מאמן לפעולה זו",
        code: "coach_permission_denied",
        permission: flag,
      });
    }
  };
}
