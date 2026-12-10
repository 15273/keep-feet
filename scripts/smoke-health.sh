#!/usr/bin/env bash
# Curl API /health (and optional proxy). Exit nonzero if unhealthy.
set -euo pipefail

BASE="${1:-${PUBLIC_API_URL:-http://localhost:3000}}"
BASE="${BASE%/}"
# Accept either https://host/api or https://host — try /health on BASE then parent
URLS=("${BASE}/health")
if [[ "$BASE" == */api ]]; then
  URLS+=("${BASE%/api}/health")
fi

ok=0
for u in "${URLS[@]}"; do
  echo "[smoke] GET $u"
  if body="$(curl -fsS --max-time 10 "$u")"; then
    echo "[smoke] $body"
    if echo "$body" | grep -q '"ok"[[:space:]]*:[[:space:]]*true\|"ok":true'; then
      ok=1
      break
    fi
  else
    echo "[smoke] failed $u" >&2
  fi
done

if [[ "$ok" -ne 1 ]]; then
  echo "[smoke] FAIL" >&2
  exit 1
fi
echo "[smoke] PASS"
