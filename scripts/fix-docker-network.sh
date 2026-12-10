#!/usr/bin/env bash
# Some Cloud Agent / nested-virt hosts install Docker with a DROP FORWARD policy
# that blocks container-to-container traffic. Opening DOCKER-USER restores Compose networking.
set -euo pipefail
if command -v iptables >/dev/null 2>&1; then
  iptables -C DOCKER-USER -j ACCEPT 2>/dev/null || iptables -I DOCKER-USER -j ACCEPT
fi
if command -v iptables-legacy >/dev/null 2>&1; then
  iptables-legacy -C DOCKER-USER -j ACCEPT 2>/dev/null || iptables-legacy -I DOCKER-USER -j ACCEPT || true
fi
echo "DOCKER-USER ACCEPT ensured"
