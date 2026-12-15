#!/usr/bin/env bash
# Dev runner: server (tsx watch, :3010) + client (vite, :5173 with /api proxy).
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  node scripts/init-env.mjs
fi
exec npm run dev
