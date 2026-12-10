import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
for (const p of [
  resolve(here, "../../../.env"),
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "../../.env"),
]) {
  if (existsSync(p)) {
    loadEnv({ path: p });
    break;
  }
}

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === "") {
    throw new Error(`Missing env var ${name}`);
  }
  return v;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProd: (process.env.NODE_ENV ?? "development") === "production",
  host: process.env.API_HOST ?? "0.0.0.0",
  port: Number(process.env.API_PORT ?? 3000),
  databaseUrl: req("DATABASE_URL", "postgres://avivfit:avivfit_dev_password@localhost:5432/avivfit"),
  databaseUrlTest: process.env.DATABASE_URL_TEST,
  appDbUrl:
    process.env.APP_DATABASE_URL ??
    process.env.DATABASE_URL?.replace("://avivfit:", "://avivfit_app:").replace(
      "avivfit_dev_password",
      "avivfit_app_password",
    ) ??
    "postgres://avivfit_app:avivfit_app_password@localhost:5432/avivfit",
  jwtSecret: req("JWT_SECRET", "dev-only-jwt-secret-change-in-prod-please-32chars"),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  publicWebUrl: process.env.PUBLIC_WEB_URL ?? "http://localhost:5173",
  publicApiUrl: process.env.PUBLIC_API_URL ?? "http://localhost:3000",
  otpTtlMinutes: Number(process.env.OTP_TTL_MINUTES ?? 10),
  inviteTtlDays: Number(process.env.INVITE_TTL_DAYS ?? 14),
  smtp: {
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    user: process.env.SMTP_USER || undefined,
    pass: process.env.SMTP_PASS || undefined,
    from: process.env.SMTP_FROM ?? "AVIVFIT <noreply@avivfit.local>",
  },
  s3: {
    endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
    publicEndpoint: process.env.S3_PUBLIC_ENDPOINT ?? "http://localhost:9000",
    region: process.env.S3_REGION ?? "us-east-1",
    accessKey: process.env.S3_ACCESS_KEY ?? "minioadmin",
    secretKey: process.env.S3_SECRET_KEY ?? "minioadmin",
    bucketMedia: process.env.S3_BUCKET_MEDIA ?? "avivfit-media",
    bucketPrivate: process.env.S3_BUCKET_PRIVATE ?? "avivfit-private",
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") === "true",
    signedUrlTtl: Number(process.env.SIGNED_URL_TTL_SECONDS ?? 300),
  },
  healthDeclarationVersion: process.env.HEALTH_DECLARATION_VERSION ?? "2026-12-10-v1",
  runMigrateOnBoot: process.env.RUN_MIGRATE_ON_BOOT === "true",
  runSeedOnBoot: process.env.RUN_SEED_ON_BOOT === "true",
};
