import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./config.js";
import { authPlugin } from "./plugins/auth.js";
import { authRoutes } from "./routes/auth.js";
import { inviteRoutes } from "./routes/invites.js";
import { clientRoutes } from "./routes/client.js";
import { coachRoutes } from "./routes/coach.js";
import { scheduleRoutes } from "./routes/schedule.js";
import { shopRoutes } from "./routes/shop.js";
import { adminRoutes } from "./routes/admin.js";
import { coachPhase2Routes } from "./routes/coach-phase2.js";
import { coachEditRoutes } from "./routes/coach-edit.js";
import { trackingClientRoutes, trackingCoachRoutes } from "./routes/tracking.js";
import { mvpV1Routes } from "./routes/mvp-v1.js";
import { reportServerError } from "./lib/error-report.js";

const here = dirname(fileURLToPath(import.meta.url));
const staticRoot = join(here, "..", "static");

export async function buildApp() {
  const app = Fastify({
    logger: env.nodeEnv !== "test",
    bodyLimit: 12 * 1024 * 1024,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });

  await app.register(cookie);

  // OED WebP (+ other public exercise media) — keep out of the JS/PWA bundle.
  await app.register(fastifyStatic, {
    root: staticRoot,
    prefix: "/media/",
    decorateReply: false,
    maxAge: env.nodeEnv === "production" ? 1000 * 60 * 60 * 24 * 30 : 0,
    immutable: env.nodeEnv === "production",
  });

  const origins = env.webOrigins.length ? env.webOrigins : [env.webOrigin];
  await app.register(cors, {
    origin: env.isProd ? origins : (origin, cb) => {
      if (!origin || origins.includes(origin) || origins.includes("*")) {
        cb(null, true);
        return;
      }
      // Dev: allow listed origins; never reflect arbitrary in production (handled above)
      cb(null, origins.includes(origin));
    },
    credentials: true,
  });

  await app.register(rateLimit, {
    global: false,
    max: 200,
    timeWindow: "1 minute",
  });

  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });
  // Register without encapsulation so the auth preHandler applies to all routes
  await authPlugin(app);

  app.get("/health", async () => ({ ok: true, service: "avivfit-api" }));

  await authRoutes(app);
  await inviteRoutes(app);
  // Encapsulate so requireAuth hooks do not cover public auth/invite routes
  await app.register(clientRoutes);
  await app.register(coachRoutes);
  await app.register(scheduleRoutes);
  await app.register(shopRoutes);
  await app.register(adminRoutes);
  await app.register(coachPhase2Routes);
  await app.register(coachEditRoutes);
  await app.register(trackingClientRoutes);
  await app.register(trackingCoachRoutes);
  await app.register(mvpV1Routes);

  app.setErrorHandler((err, req, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if ((err as { name?: string }).name === "ZodError") {
      return reply.code(400).send({ error: "בקשה לא תקינה", code: "validation", details: err });
    }
    app.log.error(err);
    if (status >= 500) {
      void reportServerError({
        message: err instanceof Error ? err.message : "server_error",
        stack: err instanceof Error ? err.stack : undefined,
        path: req.url,
        method: req.method,
        statusCode: status,
        requestId: req.id,
      });
    }
    const message = err instanceof Error ? err.message : "שגיאת שרת";
    return reply.code(status).send({
      error: status >= 500 ? "שגיאת שרת" : message,
      code: (err as { code?: string }).code,
    });
  });

  return app;
}
