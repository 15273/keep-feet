import { env } from "../config.js";

export type StepsProvider = {
  ingestWatchSteps(opts: {
    clientId: string;
    loggedOn: string;
    steps: number;
  }): Promise<{ ok: boolean; provider: string }>;
};

export class ManualStepsOnlyProvider implements StepsProvider {
  async ingestWatchSteps() {
    return { ok: false, provider: "manual-only" };
  }
}

export class WatchStepsNoopProvider implements StepsProvider {
  async ingestWatchSteps() {
    return { ok: false, provider: "watch-steps-noop" };
  }
}

export function getStepsProvider(): StepsProvider {
  if (env.features.watchSteps) return new WatchStepsNoopProvider();
  return new ManualStepsOnlyProvider();
}
