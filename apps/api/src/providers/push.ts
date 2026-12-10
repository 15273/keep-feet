import { env } from "../config.js";

export type PushProvider = {
  send(opts: {
    userId: string;
    title: string;
    body: string;
    data?: Record<string, string>;
  }): Promise<{ ok: boolean; provider: string }>;
};

export class NoopPushProvider implements PushProvider {
  async send() {
    return { ok: false, provider: "web-push-disabled" };
  }
}

export function getPushProvider(): PushProvider {
  void env.features.webPush;
  return new NoopPushProvider();
}
