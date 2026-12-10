#!/usr/bin/env bash
# Build the web app for Capacitor and sync into ios/.
# Set VITE_API_URL to your HTTPS API (e.g. https://app.example.com/api).
# When unset, an empty placeholder is baked in so the shell never silently uses /api.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export VITE_API_URL="${VITE_API_URL-}"

if [[ -z "${VITE_API_URL}" ]]; then
  echo "warn: VITE_API_URL is empty — native OTP/API calls will fail until you rebuild with a remote URL." >&2
  echo "      example: VITE_API_URL=https://app.example.com/api npm run ios:sync" >&2
fi

npm run build -w @avivfit/web
npx cap sync ios
echo "ios sync complete (API_BASE=${VITE_API_URL:-<empty>})"
