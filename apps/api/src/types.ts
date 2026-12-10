import type { Role } from "@avivfit/shared";

export type AuthContext = {
  userId: string;
  role: Role;
  email: string;
  name: string;
  clientId: string | null;
};

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}
