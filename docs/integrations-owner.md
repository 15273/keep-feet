# AVIVFIT integrations — what the owner must provide

Server-side only; keys live in env / secret store — never in the PWA. Feature flags live in `.env` (see `.env.example`). Until a flag is `true` **and** credentials are supplied, the API uses safe no-op / dev providers under `apps/api/src/providers/`.

| Integration | Phase | What owner must provide | Feature flag / env | Notes |
|-------------|-------|-------------------------|--------------------|-------|
| **Email (SMTP)** | MVP | Business domain + provider, SPF/DKIM/DMARC, from-address | `SMTP_*` | Replaces Mailpit in staging/prod. Current business mailbox: Avivfit@gmail.com (provider TBD). |
| **WhatsApp (`wa.me`)** | MVP | Phone numbers on client profiles | none | Invite + weekly send-all open prefilled chats; no Meta API. |
| **WhatsApp Business API** | Phase 2 | Meta Business portfolio, WhatsApp Business account, **approved message templates**, opt-in copy, phone number ID, permanent token | `FEATURE_WHATSAPP_BUSINESS=true`, `WA_BUSINESS_*` | Until enabled: `DevWaMeProvider`. |
| **Payments (Israeli processor)** | Phase 2 | Processor choice (Cardcom / Tranzila / Meshulam / PayPlus — TBD), merchant ID, API keys, webhook secret, invoice branding | `FEATURE_PAYMENTS=true`, `PAYMENTS_*` | MVP shop only **records** orders; `NoopPaymentProvider`. |
| **AI nutrition** | Phase 2/3 | Provider API key, DPA for food photos/text | `FEATURE_AI_NUTRITION=true`, `AI_*` | Until enabled: rule-based `parse-text`. |
| **Web Push** | Phase 2 | VAPID public/private keys; iOS needs home-screen install | `FEATURE_WEB_PUSH=true`, `VAPID_*` | Until enabled: `NoopPushProvider`. |
| **Google / Apple login** | Phase 2 | Google OAuth client; Apple Services ID + key + team ID | `FEATURE_OAUTH_GOOGLE`, `FEATURE_OAUTH_APPLE` | Until enabled: invite + OTP only. |
| **Watch / Health steps** | Phase 2/3 | HealthKit / Health Connect path + consent UX | `FEATURE_WATCH_STEPS=true` | Manual steps until then (`measurements.source=watch` ready). |
| **S3 / R2 media** | MVP | Cloudflare R2 (or S3) buckets + API token | `S3_*` | Private bucket for body photos. |
| **Backups storage** | MVP | R2/S3 backup bucket + encryption passphrase | `BACKUP_*` | See [backup-restore.md](./backup-restore.md). |
| **Error reporting** | MVP/ops | Webhook URL and/or Sentry DSN | `ERROR_REPORT_URL`, `SENTRY_DSN` | API POSTs JSON on 500s when `ERROR_REPORT_URL` set. |
| **Exercise media license** | MVP | Confirm RepDB / free-exercise-db license; **do not** copy Nutrical/Gym Visual media | import credit fields | Show source credit wherever media is shown (M7). |

## Turn-on procedure

1. Owner delivers keys + approvals into a secure channel (1Password / sealed note).
2. Ops sets env on staging → smoke test → promote to prod compose env.
3. Flip feature flag only after staging proof; keep flag off if keys missing (no hard crash).

## Auth cookie (`AUTH_COOKIE=true`)

Sets httpOnly `Secure` `SameSite=Lax` cookie `avivfit_token` on OTP verify (Bearer JWT still returned). Requires HTTPS in production (`NODE_ENV=production`).

## CORS

Set `WEB_ORIGIN` to the PWA origin(s), comma-separated. Production never reflects arbitrary origins.
