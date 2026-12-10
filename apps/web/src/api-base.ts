/**
 * Build-time API base URL.
 *
 * - PWA / Vite dev: defaults to `/api` (proxied or same-origin nginx).
 * - Capacitor iOS: set `VITE_API_URL` when building (e.g. https://app.example.com/api).
 *   `npm run ios:sync` passes an empty string when unset so a missing URL is obvious.
 */
const raw = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env
  .VITE_API_URL;

export const API_BASE: string = typeof raw === "string" ? raw : "/api";
