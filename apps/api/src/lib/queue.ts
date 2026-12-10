import PgBoss from "pg-boss";
import { env } from "../config.js";

let boss: PgBoss | null = null;

export async function getBoss(): Promise<PgBoss> {
  if (boss) return boss;
  boss = new PgBoss({ connectionString: env.databaseUrl, application_name: "avivfit-api" });
  boss.on("error", (err: Error) => console.error("pg-boss error", err));
  await boss.start();
  await boss.createQueue("notify");
  await boss.createQueue("cleanup");
  await boss.createQueue("weekly-summary");
  await boss.createQueue("tracking-reminders");
  return boss;
}

export async function enqueueTrackingReminders(payload: Record<string, unknown> = {}) {
  const b = await getBoss();
  return b.send("tracking-reminders", payload);
}

export async function enqueueNotify(payload: Record<string, unknown>) {
  const b = await getBoss();
  return b.send("notify", payload);
}

export async function enqueueWeeklySummary(payload: Record<string, unknown>) {
  const b = await getBoss();
  return b.send("weekly-summary", payload);
}

export async function stopBoss() {
  if (boss) {
    await boss.stop({ graceful: true, timeout: 5_000 });
    boss = null;
  }
}
