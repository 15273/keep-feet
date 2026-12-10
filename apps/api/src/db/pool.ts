import pg from "pg";
import { env } from "../config.js";

const { Pool } = pg;

/** Owner/migration pool (table owner; use for migrations/seed/bootstrap). */
export const adminPool = new Pool({
  connectionString: env.databaseUrl,
  options: "-c TimeZone=Asia/Jerusalem",
});

/** App role pool — RLS enforced (FORCE RLS on tenant tables). */
export const appPool = new Pool({
  connectionString: env.appDbUrl,
  options: "-c TimeZone=Asia/Jerusalem",
});

export type DbClient = pg.PoolClient;

export async function withAdmin<T>(fn: (c: DbClient) => Promise<T>): Promise<T> {
  const c = await adminPool.connect();
  try {
    return await fn(c);
  } finally {
    c.release();
  }
}

type RlsUser = { id?: string; userId?: string; role: string };

function rlsIds(user: RlsUser) {
  const id = user.userId ?? user.id;
  if (!id) throw new Error("withRls requires userId");
  return { id, role: user.role };
}

/** Run work as a specific user under RLS. */
export async function withRls<T>(user: RlsUser, fn: (c: DbClient) => Promise<T>): Promise<T> {
  const { id, role } = rlsIds(user);
  let c: DbClient;
  try {
    c = await appPool.connect();
  } catch {
    // Local fallback before app role exists
    c = await adminPool.connect();
    try {
      await c.query("BEGIN");
      await c.query(`SELECT set_config('app.user_id', $1, true)`, [id]);
      await c.query(`SELECT set_config('app.role', $1, true)`, [role]);
      await c.query(`SET LOCAL row_security = on`);
      const result = await fn(c);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      try {
        await c.query("ROLLBACK");
      } catch {
        /* ignore */
      }
      throw e;
    } finally {
      c.release();
    }
  }

  try {
    await c.query("BEGIN");
    await c.query(`SELECT set_config('app.user_id', $1, true)`, [id]);
    await c.query(`SELECT set_config('app.role', $1, true)`, [role]);
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    try {
      await c.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    c.release();
  }
}

export async function ensureAppRoleGrants(c: DbClient): Promise<void> {
  await c.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'avivfit_app') THEN
        CREATE ROLE avivfit_app LOGIN PASSWORD 'avivfit_app_password';
      END IF;
    END $$;
  `);
  await c.query(`GRANT USAGE ON SCHEMA public TO avivfit_app`);
  await c.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO avivfit_app`);
  await c.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO avivfit_app`);
  await c.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO avivfit_app`);
}
