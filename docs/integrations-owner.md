# AVIVFIT integrations — what the owner must provide

Feature flags live in `.env` (see `.env.example`). Until a flag is `true` **and** credentials are supplied, the API uses safe no-op / dev providers under `apps/api/src/providers/`.

## Email (MVP — already wired)

| Need | Env / action |
|------|----------------|
| SMTP host/port | `SMTP_HOST`, `SMTP_PORT` |
| Auth (if required) | `SMTP_USER`, `SMTP_PASS` |
| From address | `SMTP_FROM` (verified domain recommended in prod) |

Used for OTP and invite emails. Local: Mailpit.

## WhatsApp Business API (`FEATURE_WHATSAPP_BUSINESS`)

| Need | Notes |
|------|--------|
| Meta Business + WhatsApp Cloud API app | Phone number ID, permanent token |
| Approved message templates | Hebrew templates for invite / weekly summary |
| Webhook verify token (optional) | For delivery receipts |

Until enabled, MVP uses `wa.me` deep links (`DevWaMeProvider`).

## Payments (`FEATURE_PAYMENTS`)

| Need | Notes |
|------|--------|
| Processor account (e.g. Stripe / Israeli PSP) | Secret key + webhook secret |
| VAT / invoice settings | Legal entity details |

Until enabled, orders stay `recorded` and `NoopPaymentProvider` only inserts a `payments` row — no charge.

## AI nutrition (`FEATURE_AI_NUTRITION`)

| Need | Notes |
|------|--------|
| LLM API key + model | OpenAI / Anthropic / Azure, etc. |
| Data-processing agreement | Meal text may contain health-related content |

Until enabled, `RuleBasedAiNutritionProvider` uses the existing Hebrew rule parser.

## Web Push (`FEATURE_WEB_PUSH`)

| Need | Notes |
|------|--------|
| VAPID public/private keys | Generate once; store private key only on server |
| Service worker on the PWA | Client subscription flow |

Until enabled, `NoopPushProvider` acknowledges nothing.

## OAuth Google / Apple (`FEATURE_OAUTH_GOOGLE` / `FEATURE_OAUTH_APPLE`)

| Need | Notes |
|------|--------|
| Google OAuth client ID + secret | Authorized redirect URIs |
| Apple Services ID + key / team ID | Sign in with Apple |

Until enabled, `StubOAuthProvider` returns null; invite + OTP remains the only login path.

## Watch steps (`FEATURE_WATCH_STEPS`)

| Need | Notes |
|------|--------|
| HealthKit / Health Connect partner path | Or vendor webhook |
| Client device consent UX | Privacy policy update |

Until enabled, steps are manual (`POST /client/measurements` mtype=`steps`).

## Error reporting (`ERROR_REPORT_URL` / `SENTRY_DSN`)

| Need | Notes |
|------|--------|
| Collector webhook URL | `ERROR_REPORT_URL` — API POSTs JSON on 500s |
| Optional Sentry DSN | Documented; use webhook until a full Sentry SDK is wired |

## Auth cookie (`AUTH_COOKIE=true`)

Sets httpOnly `Secure` `SameSite=Lax` cookie `avivfit_token` on OTP verify (Bearer JWT still returned). Requires HTTPS in production (`NODE_ENV=production`).

## CORS

Set `WEB_ORIGIN` to the PWA origin(s), comma-separated. Production never reflects arbitrary origins.
