#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

if [[ ! -r .env.local ]]; then
  echo "Missing production settings in apps/mobile/.env.local." >&2
  exit 1
fi
unset EXPO_PUBLIC_API_URL EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_ANON_KEY
set -a
source .env.local
set +a
if [[ "${EXPO_PUBLIC_API_URL:-}" != 'https://api.soulsayit.com' ||
      "${EXPO_PUBLIC_SUPABASE_URL:-}" != 'https://qleeohkhbrdvznbwgqad.supabase.co' ||
      -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]]; then
  echo "Check the production API, Supabase URL and publishable key in apps/mobile/.env.local." >&2
  exit 1
fi
if lsof -nP -iTCP:8081 -sTCP:LISTEN; then
  echo "Stop the existing Metro in its terminal with Ctrl+C, then run pnpm metro:prod again." >&2
  exit 1
fi
unset EXPO_NO_CLIENT_ENV_VARS EXPO_PUBLIC_DEV_TIER_SECRET EXPO_PUBLIC_BURROW_SHOP_USE_CANDIDATE
export NODE_ENV=development EXPO_NO_DOTENV=1 BURROW_METRO_EXPLICIT_ENV=1
echo "Production Metro on LAN port 8081 ($EXPO_PUBLIC_API_URL)."
exec pnpm exec expo start --dev-client --lan --port 8081 --clear
