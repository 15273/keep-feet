import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { adminPool, ensureAppRoleGrants } from "./pool.js";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDirCandidates = [join(here, "../../migrations"), join(here, "../migrations")];
const migrationsDir = migrationsDirCandidates.find((p) => existsSync(p)) ?? "";
if (!migrationsDir) {
  throw new Error(`migrations directory not found near ${here}`);
}

async function migrate() {
  const client = await adminPool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await ensureAppRoleGrants(client);

    const files = (await readdir(migrationsDir))
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const { rows } = await client.query(`SELECT 1 FROM schema_migrations WHERE id = $1`, [file]);
      if (rows.length) {
        console.log(`skip ${file}`);
        continue;
      }
      const sql = await readFile(join(migrationsDir, file), "utf8");
      console.log(`apply ${file}`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations (id) VALUES ($1)`, [file]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      }
    }
    await ensureAppRoleGrants(client);
    console.log("migrations complete");
  } finally {
    client.release();
    await adminPool.end();
  }
}

migrate().catch((e) => {
  console.error(e);
  process.exit(1);
});
