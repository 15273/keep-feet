# Integrations — owner checklist (Aviv)

Server-side only; keys live in env / secret store — never in the PWA. MVP ships email OTP + `wa.me` links; the rest are **phase 2/3** behind feature flags (flags may be added by the API worker — document expected names here).

| Integration | Phase | What owner must provide | Feature flag / env (expected) | Notes |
|-------------|-------|-------------------------|-------------------------------|-------|
| **Email (SMTP)** | MVP | Business domain + provider (SendGrid/Postmark/etc.), SPF/DKIM/DMARC, from-address | `SMTP_*` | Replaces Mailpit in staging/prod. Current business mailbox: Avivfit@gmail.com (provider TBD). |
| **WhatsApp (`wa.me`)** | MVP | Phone numbers on client profiles | none | Invite + weekly send-all open prefilled chats; no Meta API. |
| **WhatsApp Business API** | Phase 2 | Meta Business portfolio, WhatsApp Business account, **approved message templates**, opt-in copy, phone number ID, permanent token | `FEATURE_WHATSAPP_BUSINESS=true`, `WA_BUSINESS_*` | Required before automated template sends. |
| **Payments (Israeli processor)** | Phase 2 | Processor choice (e.g. Cardcom / Tranzila / Meshulam / PayPlus — TBD), merchant ID, API keys, webhook secret, invoice branding | `FEATURE_PAYMENTS=true`, `PAYMENTS_*` | MVP shop only **records** orders (`status=recorded`). |
| **AI nutrition** | Phase 2/3 | Provider API key (OpenAI/Anthropic/etc.), data-processing agreement for food photos/text | `FEATURE_AI_NUTRITION=true`, `AI_*` | MVP uses rule-based `parse-text` only. |
| **Web Push** | Phase 2 | VAPID public/private keys; iOS requires home-screen install | `FEATURE_WEB_PUSH=true`, `VAPID_*` | Coach/client push after in-app notifications. |
| **Google / Apple login** | Phase 2 | Google OAuth client ID/secret; Apple Services ID + key + team ID | `FEATURE_OAUTH_GOOGLE`, `FEATURE_OAUTH_APPLE`, `GOOGLE_*`, `APPLE_*` | MVP remains email OTP + invite. |
| **Watch / Health steps** | Phase 2/3 | HealthKit / Google Fit policy + app review path if native; or manual until then | `FEATURE_WATCH_STEPS=true` | Schema already allows `measurements.source=watch`; ingestion TBD. |
| **S3 / R2 media** | MVP | Cloudflare R2 (or S3) buckets + API token | `S3_*` | Private bucket for body photos. |
| **Backups storage** | MVP | R2/S3 backup bucket + encryption passphrase | `BACKUP_*` | See [backup-restore.md](./backup-restore.md). |
| **Error reporting** | MVP/ops | Sentry DSN or HTTP webhook | `SENTRY_DSN`, `ERROR_REPORT_URL` | Documented in `.env.example`; hook may land in API/worker. |
| **Exercise media license** | MVP | Confirm RepDB / free-exercise-db license; **do not** copy Nutrical/Gym Visual media | import credit fields | Show source credit wherever media is shown (M7). |

## Turn-on procedure

1. Owner delivers keys + approvals into a secure channel (1Password / sealed note).
2. Ops sets env on staging → smoke test → promote to prod compose env.
3. Flip feature flag only after staging proof; keep flag off if keys missing (no hard crash).
