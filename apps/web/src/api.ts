const API_BASE = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || "/api";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "client" | "coach" | "admin";
  clientId?: string | null;
};

function token(): string | null {
  return localStorage.getItem("avivfit_token");
}

export function setToken(t: string | null) {
  if (t) localStorage.setItem("avivfit_token", t);
  else localStorage.removeItem("avivfit_token");
}

export async function api<T = unknown>(
  path: string,
  opts: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const headers = new Headers(opts.headers || {});
  const t = token();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  let body = opts.body;
  if (opts.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(opts.json);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || res.statusText);
    (err as Error & { status: number; data: unknown }).status = res.status;
    (err as Error & { data: unknown }).data = data;
    throw err;
  }
  return data as T;
}

export async function requestOtp(email: string) {
  return api<{ ok: boolean; devCode?: string }>("/auth/request-otp", {
    method: "POST",
    json: { email },
  });
}

export async function verifyOtp(email: string, code: string) {
  return api<{ token: string; user: SessionUser }>("/auth/verify-otp", {
    method: "POST",
    json: { email, code },
  });
}

export async function me() {
  return api<{ user: SessionUser }>("/auth/me");
}
