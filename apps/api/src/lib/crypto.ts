import { createHash, randomInt, randomBytes } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateOtpCode(): string {
  return String(randomInt(100000, 999999));
}

export function generateInviteCode(): string {
  return randomBytes(3).toString("hex").toUpperCase();
}

export function generateToken(): string {
  return randomBytes(32).toString("hex");
}
