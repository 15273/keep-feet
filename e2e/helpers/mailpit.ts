const MAILPIT = process.env.MAILPIT_URL || "http://localhost:8025";

export type MailpitMessage = {
  ID: string;
  To: Array<{ Address: string }>;
  Subject: string;
  Created: string;
};

/** Prefer newest matching message; optionally ignore OTPs seen before `afterMs`. */
export async function waitForOtp(
  email: string,
  opts: { timeoutMs?: number; pollMs?: number; afterMs?: number } = {},
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const pollMs = opts.pollMs ?? 500;
  const afterMs = opts.afterMs ?? 0;
  const start = Date.now();
  const needle = email.toLowerCase();

  while (Date.now() - start < timeoutMs) {
    const listRes = await fetch(`${MAILPIT}/api/v1/messages`);
    if (!listRes.ok) {
      await sleep(pollMs);
      continue;
    }
    const list = (await listRes.json()) as { messages?: MailpitMessage[] };
    const messages = [...(list.messages ?? [])].sort((a, b) =>
      String(b.Created).localeCompare(String(a.Created)),
    );
    for (const m of messages) {
      const created = Date.parse(m.Created);
      if (afterMs && Number.isFinite(created) && created < afterMs - 500) continue;
      const to = (m.To || []).map((t) => t.Address.toLowerCase());
      if (!to.includes(needle)) continue;
      const fullRes = await fetch(`${MAILPIT}/api/v1/message/${m.ID}`);
      if (!fullRes.ok) continue;
      const full = (await fullRes.json()) as { Text?: string; HTML?: string };
      const body = `${full.Text || ""}\n${full.HTML || ""}`;
      const match = body.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await sleep(pollMs);
  }
  throw new Error(`OTP for ${email} not found in Mailpit within ${timeoutMs}ms`);
}

export async function mailpitReachable(): Promise<boolean> {
  try {
    const r = await fetch(`${MAILPIT}/api/v1/messages`, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
