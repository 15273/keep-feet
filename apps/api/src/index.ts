import { buildApp } from "./app.js";
import { env } from "./config.js";
import { ensureBuckets } from "./lib/s3.js";
import { getBoss } from "./lib/queue.js";

async function main() {
  const app = await buildApp();
  try {
    await ensureBuckets();
  } catch (e) {
    app.log.warn({ err: e }, "S3 buckets not ready yet");
  }
  try {
    await getBoss();
  } catch (e) {
    app.log.warn({ err: e }, "pg-boss failed to start");
  }
  await app.listen({ port: env.port, host: env.host });
  app.log.info(`API listening on ${env.host}:${env.port}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
