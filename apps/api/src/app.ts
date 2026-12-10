import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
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

export async function buildApp() {
  const app = Fastify({
    logger: env.nodeEnv !== "test",
    bodyLimit: 12 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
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

  app.setErrorHandler((err, _req, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if ((err as { name?: string }).name === "ZodError") {
      return reply.code(400).send({ error: "בקשה לא תקינה", code: "validation", details: err });
    }
    app.log.error(err);
    const message = err instanceof Error ? err.message : "שגיאת שרת";
    return reply.code(status).send({
      error: status >= 500 ? "שגיאת שרת" : message,
      code: (err as { code?: string }).code,
    });
  });

  return app;
}
