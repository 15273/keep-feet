type Queryable = { query: (sql: string, params?: unknown[]) => Promise<unknown> };

export async function writeAudit(
  c: Queryable,
  opts: {
    actorUserId: string | null;
    action: string;
    entityType?: string;
    entityId?: string;
    meta?: Record<string, unknown>;
  },
) {
  await c.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, meta)
     VALUES ($1,$2,$3,$4,$5::jsonb)`,
    [
      opts.actorUserId,
      opts.action,
      opts.entityType ?? null,
      opts.entityId ?? null,
      JSON.stringify(opts.meta ?? {}),
    ],
  );
}
