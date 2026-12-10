import { env } from "../config.js";

/** Best-effort POST of 500 error payloads to Sentry-compatible or custom URL. No-op if unset. */
export async function reportServerError(payload: {
  message: string;
  path?: string;
  method?: string;
  statusCode?: number;
  stack?: string;
  requestId?: string;
}) {
  const url = env.errorReportUrl || env.sentryDsn;
  if (!url) return;
  try {
    // SENTRY_DSN is often a DSN URL — for MVP we POST JSON to ERROR_REPORT_URL preferentially.
    const target = env.errorReportUrl ?? url;
    if (!env.errorReportUrl && env.sentryDsn) {
      // Without a dedicated ingest adapter, skip raw DSN POSTs that would 401.
      // Owners should set ERROR_REPORT_URL to a collector webhook.
      return;
    }
    await fetch(target, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        service: "avivfit-api",
        env: env.nodeEnv,
        ...payload,
        ts: new Date().toISOString(),
      }),
    });
  } catch {
    /* never throw from reporter */
  }
}
