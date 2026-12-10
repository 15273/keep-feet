import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import PgBoss from "pg-boss";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
for (const p of [resolve(here, "../../../.env"), resolve(process.cwd(), "../../.env")]) {
  if (existsSync(p)) {
    loadEnv({ path: p });
    break;
  }
}

const databaseUrl =
  process.env.DATABASE_URL ?? "postgres://avivfit:avivfit_dev_password@localhost:5432/avivfit";

async function main() {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const boss = new PgBoss({ connectionString: databaseUrl, application_name: "avivfit-worker" });
  boss.on("error", (err: Error) => console.error("pg-boss", err));
  await boss.start();
  await boss.createQueue("notify");
  await boss.createQueue("cleanup");

  await boss.work("notify", async ([job]) => {
    const data = job.data as { notificationId?: string; type?: string };
    console.log("[notify]", data.type, data.notificationId);
    // Phase 1: in-app notifications are written by the API; worker acknowledges the job.
    if (data.notificationId) {
      await pool.query(`SELECT 1 FROM notifications WHERE id = $1`, [data.notificationId]);
    }
  });

  await boss.work("cleanup", async () => {
    await pool.query(`DELETE FROM auth_otps WHERE expires_at < now() - interval '1 day'`);
    await pool.query(
      `UPDATE invites SET status='expired' WHERE status IN ('sent','opened') AND expires_at < now()`,
    );
    console.log("[cleanup] ran");
  });

  await boss.schedule("cleanup", "0 * * * *", {});
  console.log("worker ready");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
