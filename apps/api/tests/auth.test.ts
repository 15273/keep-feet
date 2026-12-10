import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { FastifyInstance } from "fastify";
import { adminPool } from "../src/db/pool.js";

describe("auth flow", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("rejects verify with bad otp", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/auth/verify-otp",
      payload: { email: "client@avivfit.local", code: "000000" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("request + verify otp for seeded client", async () => {
    await adminPool.query(`DELETE FROM auth_otps WHERE email='client@avivfit.local'`);
    const req = await app.inject({
      method: "POST",
      url: "/auth/request-otp",
      payload: { email: "client@avivfit.local" },
    });
    expect(req.statusCode).toBe(200);
    const body = req.json() as { ok: boolean; devCode?: string };
    expect(body.ok).toBe(true);
    // In test/dev the handler returns devCode; if SMTP fails we still inserted OTP — read from DB
    let code = body.devCode;
    if (!code) {
      // fallback: cannot reverse hash; re-request isn't helpful. Force a known OTP for test via DB insert
      const { generateOtpCode, hashToken } = await import("../src/lib/crypto.js");
      code = generateOtpCode();
      await adminPool.query(
        `INSERT INTO auth_otps (email, code_hash, expires_at)
         VALUES ('client@avivfit.local', $1, now() + interval '10 minutes')`,
        [hashToken(code)],
      );
    }

    const ver = await app.inject({
      method: "POST",
      url: "/auth/verify-otp",
      payload: { email: "client@avivfit.local", code },
    });
    expect(ver.statusCode).toBe(200);
    const session = ver.json() as { token: string; user: { role: string; email: string } };
    expect(session.token).toBeTruthy();
    expect(session.user.role).toBe("client");

    const me = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: { authorization: `Bearer ${session.token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe("client@avivfit.local");
  });

  it("does not allow open self-signup", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/auth/request-otp",
      payload: { email: "stranger@example.com" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true });
    // no user created
    const { rows } = await adminPool.query(`SELECT 1 FROM users WHERE email='stranger@example.com'`);
    expect(rows.length).toBe(0);
  });
});
