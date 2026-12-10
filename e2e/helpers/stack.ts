const API = process.env.E2E_API_URL || "http://localhost:3000";
const WEB = process.env.E2E_BASE_URL || "http://localhost:5173";

export async function apiHealthy(): Promise<boolean> {
  try {
    const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return false;
    const j = (await r.json()) as { ok?: boolean };
    return !!j.ok;
  } catch {
    return false;
  }
}

export async function webReachable(): Promise<boolean> {
  try {
    const r = await fetch(WEB, { signal: AbortSignal.timeout(2500) });
    return r.ok;
  } catch {
    return false;
  }
}

/** Skip remaining tests in a file when the local stack is down. */
export async function requireStack(): Promise<boolean> {
  return (await apiHealthy()) && (await webReachable());
}

export { API, WEB };
