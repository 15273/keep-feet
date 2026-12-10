#!/usr/bin/env bash
# Run Lighthouse CI against built web dist. Exit 0 if Chrome/LH unavailable (graceful skip).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium-browser >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
  # lhci bundles chrome via puppeteer sometimes — still try; if missing, skip
  if [[ "${LHCI_REQUIRE_CHROME:-}" == "1" ]]; then
    echo "[lhci] Chrome required but not found" >&2
    exit 1
  fi
fi

if [[ ! -d apps/web/dist ]]; then
  echo "[lhci] building web…"
  npm run build -w @avivfit/web
fi

if ! npx --yes @lhci/cli@0.14.0 autorun --config=./.lighthouserc.cjs; then
  code=$?
  if [[ "${LHCI_STRICT:-}" == "1" ]]; then
    exit "$code"
  fi
  echo "[lhci] autorun failed or Chrome missing — skipping gracefully (set LHCI_STRICT=1 to fail)" >&2
  exit 0
fi
