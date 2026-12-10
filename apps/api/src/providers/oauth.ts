import { env } from "../config.js";

export type OAuthProvider = {
  getAuthUrl(provider: "google" | "apple", state: string): string | null;
  exchangeCode(
    provider: "google" | "apple",
    code: string,
  ): Promise<{ email: string; name?: string; sub: string } | null>;
};

export class StubOAuthProvider implements OAuthProvider {
  getAuthUrl(provider: "google" | "apple", _state: string) {
    if (provider === "google" && !env.features.oauthGoogle) return null;
    if (provider === "apple" && !env.features.oauthApple) return null;
    return null; // not configured — owner must supply client IDs
  }
  async exchangeCode() {
    return null;
  }
}

export function getOAuthProvider(): OAuthProvider {
  return new StubOAuthProvider();
}
